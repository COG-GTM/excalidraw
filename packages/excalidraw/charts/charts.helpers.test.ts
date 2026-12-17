import {
  DEFAULT_CHART_COLOR_INDEX,
  getAllColorsSpecificShade,
  getFontString,
  FONT_FAMILY,
} from "@excalidraw/common";
import { newElement, newTextElement } from "@excalidraw/element";

import type { ExcalidrawTextElement } from "@excalidraw/element/types";
import type { Radians } from "@excalidraw/math";

import {
  BAR_HEIGHT,
  CARTESIAN_BAR_HEIGHT,
  CARTESIAN_BAR_SLOT_EXTRA_MAX,
  CARTESIAN_BAR_SLOT_EXTRA_PER_SERIES,
  CARTESIAN_BASE_SLOT_WIDTH,
  CARTESIAN_GAP,
  CARTESIAN_LABEL_MAX_WIDTH_BUFFER,
  CARTESIAN_LINE_HEIGHT,
  CARTESIAN_LINE_SLOT_WIDTH,
  RADAR_PADDING,
} from "./charts.constants";
import {
  createRadarAxisLabels,
  createSeriesLegend,
  getBackgroundColor,
  getCartesianChartLayout,
  getChartDimensions,
  getColorOffset,
  getRadarDimensions,
  getRadarDisplayText,
  getRadarValueScale,
  getRotatedTextElementBottom,
  getSeriesColors,
  isSpreadsheetValidForChartType,
} from "./charts.helpers";

import type { Spreadsheet } from "./charts.types";

const palette: readonly string[] = getAllColorsSpecificShade(
  DEFAULT_CHART_COLOR_INDEX,
);

const spreadsheet = (values: number[][], labels?: string[]): Spreadsheet => ({
  title: null,
  labels: labels ?? null,
  series: values.map((v, i) => ({ title: `S${i}`, values: v })),
});

describe("charts.helpers", () => {
  describe("isSpreadsheetValidForChartType", () => {
    it("rejects missing spreadsheets and single dimension data", () => {
      expect(isSpreadsheetValidForChartType(null, "bar")).toBe(false);
      expect(isSpreadsheetValidForChartType(spreadsheet([[1]]), "bar")).toBe(
        false,
      );
    });

    it("requires at least two dimensions for cartesian charts", () => {
      expect(isSpreadsheetValidForChartType(spreadsheet([[1, 2]]), "bar")).toBe(
        true,
      );
      expect(
        isSpreadsheetValidForChartType(spreadsheet([[1, 2]]), "line"),
      ).toBe(true);
    });

    it("requires at least three dimensions for radar charts", () => {
      expect(
        isSpreadsheetValidForChartType(spreadsheet([[1, 2]]), "radar"),
      ).toBe(false);
      expect(
        isSpreadsheetValidForChartType(
          spreadsheet([[1, 2]], ["a", "b", "c"]),
          "radar",
        ),
      ).toBe(true);
    });
  });

  describe("getCartesianChartLayout", () => {
    it("uses the base slot width for a single bar series", () => {
      expect(getCartesianChartLayout("bar", 1)).toEqual({
        slotWidth: CARTESIAN_BASE_SLOT_WIDTH,
        gap: CARTESIAN_GAP,
        chartHeight: CARTESIAN_BAR_HEIGHT,
        xLabelMaxWidth:
          CARTESIAN_BASE_SLOT_WIDTH +
          CARTESIAN_GAP * 3 +
          CARTESIAN_LABEL_MAX_WIDTH_BUFFER,
      });
    });

    it("widens slots per extra series up to a maximum", () => {
      expect(getCartesianChartLayout("bar", 2).slotWidth).toBe(
        CARTESIAN_BASE_SLOT_WIDTH + CARTESIAN_BAR_SLOT_EXTRA_PER_SERIES,
      );
      expect(getCartesianChartLayout("bar", 50).slotWidth).toBe(
        CARTESIAN_BASE_SLOT_WIDTH + CARTESIAN_BAR_SLOT_EXTRA_MAX,
      );
    });

    it("uses line chart dimensions for line charts", () => {
      const layout = getCartesianChartLayout("line", 1);
      expect(layout.slotWidth).toBe(CARTESIAN_LINE_SLOT_WIDTH);
      expect(layout.chartHeight).toBe(CARTESIAN_LINE_HEIGHT);
    });
  });

  describe("dimensions", () => {
    it("computes cartesian chart size from slot count", () => {
      const layout = getCartesianChartLayout("bar", 1);
      expect(getChartDimensions(spreadsheet([[1, 2, 3]]), layout)).toEqual({
        chartWidth: (layout.slotWidth + layout.gap) * 3 + layout.gap,
        chartHeight: layout.chartHeight + layout.gap * 2,
      });
    });

    it("computes a square radar chart", () => {
      const size = BAR_HEIGHT + RADAR_PADDING * 2;
      expect(getRadarDimensions()).toEqual({
        chartWidth: size,
        chartHeight: size,
      });
    });
  });

  describe("colors", () => {
    it("returns no colors for empty series", () => {
      expect(getSeriesColors(0, 0)).toEqual([]);
    });

    it("starts at the color offset and picks distinct colors", () => {
      const colors = getSeriesColors(3, 2);
      expect(colors[0]).toBe(palette[2]);
      expect(new Set(colors).size).toBe(3);
      expect(colors.every((color) => palette.includes(color))).toBe(true);
    });

    it("cycles colors when there are more series than palette entries", () => {
      const count = palette.length + 2;
      const colors = getSeriesColors(count, 0);
      expect(colors).toHaveLength(count);
      expect(new Set(colors).size).toBe(palette.length);
      expect(colors[palette.length]).toBe(colors[0]);
    });

    it("normalizes negative offsets into the palette", () => {
      expect(getSeriesColors(1, -1)).toEqual([palette[palette.length - 1]]);
    });

    it("derives a stable color offset from a seed", () => {
      const offset = getColorOffset(12345);
      expect(getColorOffset(12345)).toBe(offset);
      expect(offset).toBeGreaterThanOrEqual(0);
      expect(offset).toBeLessThan(palette.length);
      expect(getBackgroundColor(offset)).toBe(palette[offset]);
    });

    it("falls back to a random offset without a usable seed", () => {
      const spy = vi.spyOn(Math, "random").mockReturnValue(0.99);
      try {
        expect(getColorOffset()).toBe(palette.length - 1);
        expect(getColorOffset(Number.NaN)).toBe(palette.length - 1);
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe("getRadarValueScale", () => {
    it("normalizes linearly against the max value and clamps negatives", () => {
      const scale = getRadarValueScale(
        spreadsheet([
          [10, 5],
          [2, -4],
        ]).series,
        2,
      );
      expect(scale.renderSteps).toBe(false);
      expect(scale.normalize(5, 0)).toBe(0.5);
      expect(scale.normalize(10, 0)).toBe(1);
      expect(scale.normalize(-3, 0)).toBe(0);
    });

    it("uses a log scale for a single series with a wide value range", () => {
      const scale = getRadarValueScale(spreadsheet([[1, 1000]]).series, 2);
      expect(scale.normalize(1000, 0)).toBeCloseTo(1);
      expect(scale.normalize(1, 0)).toBeCloseTo(
        Math.log10(2) / Math.log10(1001),
      );
      expect(scale.normalize(1, 0)).toBeGreaterThan(1 / 1000);
    });

    it("never divides by less than one", () => {
      const scale = getRadarValueScale(spreadsheet([[0, 0]]).series, 2);
      expect(scale.normalize(0.5, 0)).toBe(0.5);
    });
  });

  describe("text helpers", () => {
    const fontString = getFontString({
      fontFamily: FONT_FAMILY.Excalifont,
      fontSize: 16,
    });

    it("does not wrap single words", () => {
      expect(getRadarDisplayText("  Supercalifragilistic", fontString, 1)).toBe(
        "  Supercalifragilistic",
      );
    });

    it("wraps multi-word text to the max width", () => {
      expect(getRadarDisplayText("one two three", fontString, 1)).toContain(
        "\n",
      );
    });

    it("computes the bottom of unrotated and rotated elements", () => {
      const rectangle = newElement({
        type: "rectangle",
        x: 10,
        y: 20,
        width: 30,
        height: 40,
      });
      expect(getRotatedTextElementBottom(rectangle)).toBe(60);

      const text = newTextElement({ text: "label", x: 0, y: 100 });
      expect(getRotatedTextElementBottom(text)).toBeCloseTo(
        text.y + text.height,
      );

      const rotated = newTextElement({
        text: "a long axis label",
        x: 0,
        y: 100,
        angle: (Math.PI / 2) as Radians,
      });
      expect(rotated.width).toBeGreaterThan(rotated.height);
      expect(getRotatedTextElementBottom(rotated)).toBeCloseTo(
        rotated.y + rotated.height / 2 + rotated.width / 2,
      );
    });
  });

  describe("createRadarAxisLabels", () => {
    it("places and aligns labels around the radar", () => {
      const angles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
      const { axisLabels, axisLabelTopY, axisLabelBottomY } =
        createRadarAxisLabels(
          ["right", "bottom", "left", "top"],
          angles,
          0,
          0,
          100,
          "#fff",
        );

      expect(
        axisLabels.map((label) => (label as ExcalidrawTextElement).textAlign),
      ).toEqual(["left", "center", "right", "center"]);
      const [right, bottom, left, top] = axisLabels;
      expect(right.x).toBeGreaterThan(100);
      expect(left.x).toBeLessThan(-100);
      expect(bottom.y).toBeGreaterThan(100);
      expect(top.y).toBeLessThan(-100);
      expect(axisLabelTopY).toBe(Math.min(...axisLabels.map((l) => l.y)));
      expect(axisLabelBottomY).toBe(
        Math.max(...axisLabels.map((l) => l.y + l.height)),
      );
    });
  });

  describe("createSeriesLegend", () => {
    it("omits the legend for a single series", () => {
      expect(
        createSeriesLegend(spreadsheet([[1, 2]]).series, ["#f00"], 0, 0, 0, ""),
      ).toEqual([]);
    });

    it("renders a swatch and label per series, defaulting untitled names", () => {
      const series = [
        { title: "Revenue", values: [1] },
        { title: "  ", values: [2] },
      ];
      const legend = createSeriesLegend(
        series,
        ["#f00", "#0f0"],
        200,
        50,
        10,
        "#fff",
      );

      const [pill, ...items] = legend;
      expect(pill.type).toBe("rectangle");
      expect(pill.backgroundColor).toBe("transparent");
      const swatches = items.filter((el) => el.type === "rectangle");
      const labels = items.filter((el) => el.type === "text");
      expect(swatches.map((el) => el.backgroundColor)).toEqual([
        "#f00",
        "#0f0",
      ]);
      expect(labels.map((el) => (el as any).originalText)).toEqual([
        "Revenue",
        "Series 2",
      ]);
    });
  });
});
