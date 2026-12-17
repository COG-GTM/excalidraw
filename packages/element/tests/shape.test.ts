import { applyDarkModeFilter, THEME } from "@excalidraw/common";
import { pointFrom } from "@excalidraw/math";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";

import type { LocalPoint } from "@excalidraw/math";

import {
  ShapeCache,
  generateRoughOptions,
  getElementShape,
  getFreedrawOutlinePoints,
  toggleLinePolygonState,
} from "../src/shape";

import type {
  ExcalidrawEllipseElement,
  ExcalidrawLineElement,
  ExcalidrawRectangleElement,
} from "../src/types";

const points = (...coords: [number, number][]) =>
  coords.map(([x, y]) => pointFrom<LocalPoint>(x, y));

describe("shape", () => {
  describe("generateRoughOptions", () => {
    it("uses solid stroke settings and fills opaque shapes", () => {
      const element = API.createElement({
        type: "rectangle",
        strokeWidth: 2,
        roughness: 1,
        backgroundColor: "#ffc9c9",
        fillStyle: "cross-hatch",
      });
      const options = generateRoughOptions(element);

      expect(options).toMatchObject({
        seed: element.seed,
        strokeLineDash: undefined,
        disableMultiStroke: false,
        strokeWidth: 2,
        fillWeight: 1,
        hachureGap: 8,
        roughness: 1,
        fillStyle: "cross-hatch",
        fill: "#ffc9c9",
        preserveVertices: true,
      });
    });

    it("widens dashed and dotted strokes and disables multi-stroke", () => {
      const dashed = generateRoughOptions(
        API.createElement({ strokeStyle: "dashed", strokeWidth: 2 }),
      );
      expect(dashed.strokeLineDash).toEqual([8, 10]);
      expect(dashed.disableMultiStroke).toBe(true);
      expect(dashed.strokeWidth).toBe(2.5);

      const dotted = generateRoughOptions(
        API.createElement({ strokeStyle: "dotted", strokeWidth: 1 }),
      );
      expect(dotted.strokeLineDash).toEqual([1.5, 7]);
    });

    it("does not fill transparent shapes and smooths ellipses", () => {
      const options = generateRoughOptions(
        API.createElement({ type: "ellipse", backgroundColor: "transparent" }),
      );
      expect(options.fill).toBeUndefined();
      expect(options.curveFitting).toBe(1);
    });

    it("reduces roughness for small elements", () => {
      expect(
        generateRoughOptions(
          API.createElement({ width: 30, height: 30, roughness: 2 }),
        ).roughness,
      ).toBe(1);
      expect(
        generateRoughOptions(
          API.createElement({ width: 5, height: 5, roughness: 2 }),
        ).roughness,
      ).toBeCloseTo(2 / 3);
      expect(
        generateRoughOptions(
          API.createElement({ width: 100, height: 100, roughness: 2 }),
        ).roughness,
      ).toBe(2);
    });

    it("applies the dark mode filter to colors", () => {
      const options = generateRoughOptions(
        API.createElement({ strokeColor: "#1e1e1e", backgroundColor: "#fff" }),
        false,
        true,
      );
      expect(options.stroke).toBe(applyDarkModeFilter("#1e1e1e", true));
      expect(options.fill).toBe(applyDarkModeFilter("#fff", true));
    });

    it("only fills closed lines", () => {
      const open = generateRoughOptions(
        API.createElement({
          type: "line",
          backgroundColor: "#000",
          points: points([0, 0], [100, 0], [100, 100]),
        }),
      );
      expect(open.fill).toBeUndefined();

      const closed = generateRoughOptions(
        API.createElement({
          type: "line",
          backgroundColor: "#000",
          points: points([0, 0], [100, 0], [100, 100], [0, 0]),
        }),
      );
      expect(closed.fill).toBe("#000");
    });

    it("preserves vertices for continuous paths or low roughness", () => {
      const cartoonist = API.createElement({ roughness: 2 });
      expect(generateRoughOptions(cartoonist).preserveVertices).toBe(false);
      expect(generateRoughOptions(cartoonist, true).preserveVertices).toBe(
        true,
      );
    });

    it("throws for element types without rough options", () => {
      expect(() =>
        generateRoughOptions(API.createElement({ type: "text", text: "x" })),
      ).toThrow("Unimplemented type text");
    });
  });

  describe("ShapeCache", () => {
    afterEach(() => ShapeCache.destroy());

    it("caches generated shapes per theme", () => {
      const element = API.createElement({
        type: "rectangle",
      }) as ExcalidrawRectangleElement;
      expect(ShapeCache.get(element, null)).toBeUndefined();

      const shape = ShapeCache.generateElementShape(element, null);
      expect(shape).toBeTruthy();
      expect(ShapeCache.get(element, null)).toBe(shape);
      expect(ShapeCache.get(element, THEME.LIGHT)).toBe(shape);
      expect(ShapeCache.get(element, THEME.DARK)).toBeUndefined();
      expect(ShapeCache.generateElementShape(element, null)).toBe(shape);

      ShapeCache.delete(element);
      expect(ShapeCache.get(element, null)).toBeUndefined();
    });

    it("never caches shapes generated for export", () => {
      const element = API.createElement({
        type: "ellipse",
      }) as ExcalidrawEllipseElement;
      ShapeCache.generateElementShape(element, {
        isExporting: true,
        canvasBackgroundColor: "#fff",
        embedsValidationStatus: new Map(),
        theme: THEME.LIGHT,
      });
      expect(ShapeCache.get(element, null)).toBeUndefined();
    });
  });

  describe("getElementShape", () => {
    it("returns the geometric shape used for hit testing", () => {
      const rectangle = API.createElement({ type: "rectangle" });
      const ellipse = API.createElement({ type: "ellipse" });
      const line = API.createElement({
        type: "line",
        points: points([0, 0], [100, 100]),
      });
      const freedraw = API.createElement({
        type: "freedraw",
        points: points([0, 0], [10, 10], [20, 0]),
      });
      const elementsMap = new Map(
        [rectangle, ellipse, line, freedraw].map((el) => [el.id, el]),
      );

      expect(getElementShape(rectangle, elementsMap).type).toBe("polygon");
      expect(getElementShape(ellipse, elementsMap).type).toBe("ellipse");
      expect(getElementShape(line, elementsMap).type).toBe("polycurve");
      expect(getElementShape(freedraw, elementsMap).type).toBe("polyline");
    });
  });

  describe("toggleLinePolygonState", () => {
    const line = (...coords: [number, number][]) =>
      API.createElement({
        type: "line",
        points: points(...coords),
      }) as ExcalidrawLineElement;

    it("closes an open line by appending its first point", () => {
      expect(
        toggleLinePolygonState(line([0, 0], [100, 0], [100, 100]), true),
      ).toEqual({
        polygon: true,
        points: [
          [0, 0],
          [100, 0],
          [100, 100],
          [0, 0],
        ],
      });
    });

    it("snaps a nearly closed line's last point onto its first point", () => {
      expect(
        toggleLinePolygonState(line([0, 0], [100, 0], [100, 100], [5, 5]), true)
          ?.points,
      ).toEqual([
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 0],
      ]);
    });

    it("refuses lines that cannot form a polygon", () => {
      expect(toggleLinePolygonState(line([0, 0], [100, 0]), true)).toBeNull();
    });

    it("keeps the points when opening a polygon", () => {
      const element = {
        ...line([0, 0], [100, 0], [100, 100], [0, 0]),
        polygon: true,
      };
      expect(toggleLinePolygonState(element, false)).toEqual({
        polygon: false,
        points: element.points,
      });
    });
  });

  describe("getFreedrawOutlinePoints", () => {
    it("outlines variable and constant width strokes around the points", () => {
      const variable = API.createElement({
        type: "freedraw",
        points: points([0, 0], [50, 0], [100, 0]),
      });
      const constant = API.createElement({
        type: "freedraw",
        points: points([0, 0], [50, 0], [100, 0]),
        strokeOptions: { variability: "constant" } as any,
      });

      for (const element of [variable, constant]) {
        const outline = getFreedrawOutlinePoints(element);
        expect(outline.length).toBeGreaterThan(2);
        const ys = outline.map(([, y]) => y);
        expect(Math.min(...ys)).toBeLessThan(0);
        expect(Math.max(...ys)).toBeGreaterThan(0);
      }

      expect(getFreedrawOutlinePoints(constant)).not.toEqual(
        getFreedrawOutlinePoints(variable),
      );
    });
  });
});
