import { arrayToMap, ROUNDNESS } from "@excalidraw/common";
import { getDefaultAppState } from "@excalidraw/excalidraw/appState";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";

import type { GlobalPoint } from "@excalidraw/math";
import type { AppState } from "@excalidraw/excalidraw/types";

import { convertToShape } from "../src/convertToShape";

import type { ExcalidrawElement } from "../src/types";

const edge = (
  from: readonly [number, number],
  to: readonly [number, number],
  steps: number,
): GlobalPoint[] =>
  Array.from(
    { length: steps },
    (_, i) =>
      [
        from[0] + ((to[0] - from[0]) * i) / steps,
        from[1] + ((to[1] - from[1]) * i) / steps,
      ] as GlobalPoint,
  );

const outline = (corners: readonly [number, number][]): GlobalPoint[] => [
  ...corners.flatMap((corner, i) => edge(corner, corners[(i + 1) % 4], 18)),
  corners[0] as GlobalPoint,
];

// 200x120 box drawn from (100, 100)
const rectanglePoints = outline([
  [100, 100],
  [300, 100],
  [300, 220],
  [100, 220],
]);

const ellipsePoints = (): GlobalPoint[] => {
  const points: GlobalPoint[] = [];
  for (let a = 0; a <= Math.PI * 2 + 0.05; a += 0.1) {
    points.push([
      200 + Math.cos(a) * 100,
      160 + Math.sin(a) * 60,
    ] as GlobalPoint);
  }
  return points;
};

const appState = (overrides: Partial<AppState> = {}) =>
  ({ ...getDefaultAppState(), ...overrides } as AppState);

const convert = (
  points: GlobalPoint[],
  overrides: Partial<AppState> = {},
  elements: ExcalidrawElement[] = [],
  previousElement: ExcalidrawElement | null = null,
) =>
  convertToShape(
    points,
    appState(overrides),
    arrayToMap(elements),
    previousElement,
  );

describe("convertToShape", () => {
  it("converts a drawn box into a rectangle using the current item style", () => {
    const shape = convert(rectanglePoints, {
      currentItemStrokeColor: "#e03131",
      currentItemBackgroundColor: "#ffc9c9",
      currentItemOpacity: 50,
      currentItemRoundness: "sharp",
    });

    expect(shape).toMatchObject({
      type: "rectangle",
      x: 100,
      y: 100,
      width: 200,
      height: 120,
      angle: 0,
      frameId: null,
      roundness: null,
      strokeColor: "#e03131",
      backgroundColor: "#ffc9c9",
      opacity: 50,
    });
  });

  it("applies round corners when the current roundness is round", () => {
    expect(
      convert(rectanglePoints, { currentItemRoundness: "round" }),
    ).toMatchObject({
      type: "rectangle",
      roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
    });
    expect(
      convert(ellipsePoints(), { currentItemRoundness: "round" }),
    ).toMatchObject({
      type: "ellipse",
      roundness: { type: ROUNDNESS.PROPORTIONAL_RADIUS },
    });
  });

  it("places the shape inside an enclosing frame", () => {
    const frame = API.createElement({
      type: "frame",
      id: "frame",
      x: 0,
      y: 0,
      width: 500,
      height: 500,
    });
    const smallFrame = API.createElement({
      type: "frame",
      id: "small",
      x: 0,
      y: 0,
      width: 150,
      height: 150,
    });

    expect(convert(rectanglePoints, {}, [smallFrame, frame])?.frameId).toBe(
      "frame",
    );
    expect(
      convertToShape(rectanglePoints, appState(), arrayToMap([frame]), null, [
        smallFrame,
      ])?.frameId,
    ).toBeNull();
  });

  it("converts a straight stroke into a two-point line", () => {
    const shape = convert([
      ...edge([100, 100], [400, 100], 40),
      [400, 100] as GlobalPoint,
    ]);

    expect(shape?.type).toBe("line");
    expect(shape).toMatchObject({ x: 100, y: 100 });
    expect((shape as any).points).toEqual([
      [0, 0],
      [300, 0],
    ]);
  });

  it("returns nothing for strokes too small to recognize", () => {
    expect(
      convert([
        [0, 0],
        [5, 5],
        [10, 0],
      ] as GlobalPoint[]),
    ).toBeUndefined();
  });

  it("does not convert into a different shape while continuing an arrow", () => {
    const arrow = API.createElement({ type: "arrow" });
    expect(convert(rectanglePoints, {}, [], arrow)).toBeUndefined();
  });
});
