import { arrayToMap } from "@excalidraw/common";
import { pointFrom } from "@excalidraw/math";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";

import type { LocalPoint } from "@excalidraw/math";

import { Scene } from "../src/Scene";
import {
  getResizeArrowDirection,
  getResizeOffsetXY,
  measureFontSizeFromWidth,
  rescalePointsInElement,
  resizeSingleElement,
} from "../src/resizeElements";

import type { FractionalIndex } from "../src/types";

describe("resizeElements helpers", () => {
  describe("getResizeOffsetXY", () => {
    const element = API.createElement({
      type: "rectangle",
      x: 0,
      y: 0,
      width: 100,
      height: 50,
    });
    const elementsMap = arrayToMap([element]);

    it.each([
      ["n", [70, 70]],
      ["s", [70, 20]],
      ["w", [120, 45]],
      ["e", [20, 45]],
      ["nw", [120, 70]],
      ["ne", [20, 70]],
      ["sw", [120, 20]],
      ["se", [20, 20]],
    ] as const)(
      "measures the pointer offset from the %s handle",
      (handle, expected) => {
        const [x, y] = getResizeOffsetXY(
          handle,
          [element],
          elementsMap,
          120,
          70,
        );
        expect(x).toBeCloseTo(expected[0]);
        expect(y).toBeCloseTo(expected[1]);
      },
    );

    it("returns no offset without a handle", () => {
      expect(getResizeOffsetXY(false, [element], elementsMap, 120, 70)).toEqual(
        [0, 0],
      );
    });

    it("uses the common bounds of multiple elements", () => {
      const other = API.createElement({
        type: "rectangle",
        x: 200,
        y: 100,
        width: 100,
        height: 100,
      });
      const [x, y] = getResizeOffsetXY(
        "se",
        [element, other],
        arrayToMap([element, other]),
        310,
        205,
      );
      expect(x).toBeCloseTo(10);
      expect(y).toBeCloseTo(5);
    });

    it("rotates the offset into the element's frame", () => {
      const rotated = API.createElement({
        type: "rectangle",
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        angle: Math.PI,
      });
      // a pointer at the visual top-left corner is the rotated "se" corner
      const [x, y] = getResizeOffsetXY(
        "se",
        [rotated],
        arrayToMap([rotated]),
        0,
        0,
      );
      expect(x).toBeCloseTo(0);
      expect(y).toBeCloseTo(0);
    });
  });

  describe("getResizeArrowDirection", () => {
    const arrow = (end: [number, number]) =>
      API.createElement({
        type: "arrow",
        points: [pointFrom<LocalPoint>(0, 0), pointFrom<LocalPoint>(...end)],
      });

    it("resizes the end point when dragging towards it", () => {
      expect(getResizeArrowDirection("ne", arrow([100, 50]))).toBe("end");
      expect(getResizeArrowDirection("se", arrow([100, 50]))).toBe("end");
      expect(getResizeArrowDirection("nw", arrow([-100, -50]))).toBe("end");
      expect(getResizeArrowDirection("sw", arrow([-100, 50]))).toBe("end");
    });

    it("resizes the origin otherwise", () => {
      expect(getResizeArrowDirection("nw", arrow([100, 50]))).toBe("origin");
      expect(getResizeArrowDirection("sw", arrow([100, 50]))).toBe("origin");
      expect(getResizeArrowDirection("se", arrow([-100, -50]))).toBe("origin");
      expect(getResizeArrowDirection("ne", arrow([-100, 50]))).toBe("origin");
    });
  });

  describe("rescalePointsInElement", () => {
    it("does not touch non-linear elements", () => {
      expect(
        rescalePointsInElement(API.createElement({}), 10, 10, false),
      ).toEqual({});
    });

    it("scales linear element points to the new size", () => {
      const line = API.createElement({
        type: "line",
        points: [pointFrom<LocalPoint>(0, 0), pointFrom<LocalPoint>(50, 100)],
      });
      expect(rescalePointsInElement(line, 100, 50, false)).toEqual({
        points: [
          [0, 0],
          [100, 50],
        ],
      });
    });
  });

  describe("measureFontSizeFromWidth", () => {
    it("scales the font size proportionally to the width", () => {
      const text = API.createElement({
        type: "text",
        text: "hi",
        fontSize: 20,
      });
      expect(
        measureFontSizeFromWidth(text, arrayToMap([text]), text.width * 2),
      ).toEqual({ size: 40 });
    });

    it("refuses font sizes below the minimum", () => {
      const text = API.createElement({
        type: "text",
        text: "hi",
        fontSize: 20,
      });
      expect(
        measureFontSizeFromWidth(text, arrayToMap([text]), text.width / 100),
      ).toBeNull();
    });
  });

  describe("resizeSingleElement", () => {
    const resize = (
      handle: "se" | "nw",
      opts: { shouldResizeFromCenter?: boolean } = {},
    ) => {
      const element = API.createElement({
        type: "rectangle",
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        index: "a0" as FractionalIndex,
      });
      const original = { ...element };
      const scene = new Scene([element]);
      resizeSingleElement(
        200,
        150,
        element,
        original,
        arrayToMap([original]),
        scene,
        handle,
        opts,
      );
      return element;
    };

    it("keeps the opposite corner fixed", () => {
      expect(resize("se")).toMatchObject({
        x: 0,
        y: 0,
        width: 200,
        height: 150,
      });
      expect(resize("nw")).toMatchObject({
        x: -100,
        y: -50,
        width: 200,
        height: 150,
      });
    });

    it("keeps the center fixed when resizing from center", () => {
      expect(resize("se", { shouldResizeFromCenter: true })).toMatchObject({
        x: -50,
        y: -25,
        width: 200,
        height: 150,
      });
    });
  });
});
