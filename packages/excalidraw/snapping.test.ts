import { arrayToMap, KEYS } from "@excalidraw/common";
import { getCommonBounds } from "@excalidraw/element";
import { pointFrom } from "@excalidraw/math";

import type { GlobalPoint } from "@excalidraw/math";
import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import { getDefaultAppState } from "./appState";
import {
  SnapCache,
  areRoughlyEqual,
  getElementsCorners,
  getReferenceSnapPoints,
  getSnapDistance,
  getSnapLinesAtPointer,
  getVisibleGaps,
  isActiveToolNonLinearSnappable,
  isGridModeEnabled,
  isSnappingEnabled,
  snapDraggedElements,
  snapNewElement,
  snapResizingElements,
} from "./snapping";
import { API } from "./tests/helpers/api";

import type { AppClassProperties, AppState } from "./types";

const noModifiers = {
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
};

const ctrlOrCmd = { ...noModifiers, [KEYS.CTRL_OR_CMD]: true };

const createApp = (
  state: Partial<AppState> = {},
  props: { gridModeEnabled?: boolean } = {},
) =>
  ({
    props,
    state: {
      ...getDefaultAppState(),
      width: 2000,
      height: 2000,
      offsetLeft: 0,
      offsetTop: 0,
      scrollX: 0,
      scrollY: 0,
      zoom: { value: 1 },
      objectsSnapModeEnabled: true,
      ...state,
    },
  } as unknown as AppClassProperties);

const rect = (id: string, x: number, y: number, width = 100, height = 100) =>
  API.createElement({ type: "rectangle", id, x, y, width, height });

const primeSnapCache = (
  elements: NonDeletedExcalidrawElement[],
  selected: NonDeletedExcalidrawElement[],
  appState: AppState,
) => {
  const elementsMap = arrayToMap(elements);
  SnapCache.setReferenceSnapPoints(
    getReferenceSnapPoints(elements, selected, appState, elementsMap),
  );
  SnapCache.setVisibleGaps(
    getVisibleGaps(elements, selected, appState, elementsMap),
  );
  return elementsMap;
};

describe("snapping", () => {
  afterEach(() => {
    SnapCache.destroy();
  });

  describe("primitives", () => {
    it("scales the snap distance inversely with zoom", () => {
      expect(getSnapDistance(1)).toBe(8);
      expect(getSnapDistance(2)).toBe(4);
      expect(getSnapDistance(0.5)).toBe(16);
    });

    it("compares numbers within the given precision", () => {
      expect(areRoughlyEqual(1, 1.005)).toBe(true);
      expect(areRoughlyEqual(1, 1.02)).toBe(false);
      expect(areRoughlyEqual(1, 1.4, 0.5)).toBe(true);
    });

    it("only treats shape-like tools as non-linear snappable", () => {
      for (const tool of [
        "rectangle",
        "ellipse",
        "diamond",
        "frame",
        "magicframe",
        "image",
        "text",
      ] as const) {
        expect(isActiveToolNonLinearSnappable(tool)).toBe(true);
      }
      for (const tool of ["arrow", "line", "freedraw", "selection"] as const) {
        expect(isActiveToolNonLinearSnappable(tool)).toBe(false);
      }
    });

    it("stores and clears cached reference points and gaps", () => {
      const points = [pointFrom<GlobalPoint>(1, 2)];
      const gaps = { horizontalGaps: [], verticalGaps: [] };
      SnapCache.setReferenceSnapPoints(points);
      SnapCache.setVisibleGaps(gaps);
      expect(SnapCache.getReferenceSnapPoints()).toBe(points);
      expect(SnapCache.getVisibleGaps()).toBe(gaps);

      SnapCache.destroy();
      expect(SnapCache.getReferenceSnapPoints()).toBeNull();
      expect(SnapCache.getVisibleGaps()).toBeNull();
    });
  });

  describe("isGridModeEnabled", () => {
    it("prefers the host prop over app state", () => {
      expect(isGridModeEnabled(createApp({ gridModeEnabled: true }))).toBe(
        true,
      );
      expect(
        isGridModeEnabled(
          createApp({ gridModeEnabled: true }, { gridModeEnabled: false }),
        ),
      ).toBe(false);
    });
  });

  describe("isSnappingEnabled", () => {
    const selectedElements = [rect("a", 0, 0)];

    it("snaps when object snapping is on and ctrl/cmd is not held", () => {
      const app = createApp();
      expect(
        isSnappingEnabled({ app, event: noModifiers, selectedElements }),
      ).toBe(true);
      expect(
        isSnappingEnabled({ app, event: ctrlOrCmd, selectedElements }),
      ).toBe(false);
    });

    it("lets ctrl/cmd temporarily enable snapping unless grid mode is on", () => {
      expect(
        isSnappingEnabled({
          app: createApp({ objectsSnapModeEnabled: false }),
          event: ctrlOrCmd,
          selectedElements,
        }),
      ).toBe(true);
      expect(
        isSnappingEnabled({
          app: createApp({
            objectsSnapModeEnabled: false,
            gridModeEnabled: true,
          }),
          event: ctrlOrCmd,
          selectedElements,
        }),
      ).toBe(false);
    });

    it("disables snapping while lasso-selecting but not while lasso-dragging", () => {
      const lassoTool = {
        ...getDefaultAppState().activeTool,
        type: "lasso",
      } as AppState["activeTool"];
      expect(
        isSnappingEnabled({
          app: createApp({ activeTool: lassoTool }),
          event: noModifiers,
          selectedElements,
        }),
      ).toBe(false);
      expect(
        isSnappingEnabled({
          app: createApp({
            activeTool: lassoTool,
            selectedElementsAreBeingDragged: true,
          }),
          event: noModifiers,
          selectedElements,
        }),
      ).toBe(true);
    });

    it("without an event, follows the snap mode but never snaps a lone arrow", () => {
      const event = null as unknown as typeof noModifiers;
      expect(
        isSnappingEnabled({ app: createApp(), event, selectedElements }),
      ).toBe(true);
      expect(
        isSnappingEnabled({
          app: createApp({ objectsSnapModeEnabled: false }),
          event,
          selectedElements,
        }),
      ).toBe(false);
      expect(
        isSnappingEnabled({
          app: createApp(),
          event,
          selectedElements: [API.createElement({ type: "arrow" })],
        }),
      ).toBe(false);
    });
  });

  describe("getElementsCorners", () => {
    it("returns the four corners and the center of a rectangle", () => {
      const element = rect("r", 0, 0, 100, 50);
      expect(getElementsCorners([element], arrayToMap([element]))).toEqual([
        [0, 0],
        [100, 0],
        [0, 50],
        [100, 50],
        [50, 25],
      ]);
    });

    it("omits the center and applies a drag offset", () => {
      const element = rect("r", 0, 0, 100, 50);
      expect(
        getElementsCorners([element], arrayToMap([element]), {
          omitCenter: true,
          dragOffset: { x: 10, y: -5 },
        }),
      ).toEqual([
        [10, -5],
        [110, -5],
        [10, 45],
        [110, 45],
      ]);
    });

    it("rotates corners around the element center", () => {
      const element = API.createElement({
        type: "rectangle",
        x: 0,
        y: 0,
        width: 100,
        height: 50,
        angle: Math.PI / 2,
      });
      const [topLeft, , , , center] = getElementsCorners(
        [element],
        arrayToMap([element]),
      );
      expect(topLeft[0]).toBeCloseTo(75);
      expect(topLeft[1]).toBeCloseTo(-25);
      expect(center).toEqual([50, 25]);
    });

    it("uses side midpoints for ellipses unless bounding box corners are requested", () => {
      const element = API.createElement({
        type: "ellipse",
        x: 0,
        y: 0,
        width: 100,
        height: 60,
      });
      const elementsMap = arrayToMap([element]);
      expect(getElementsCorners([element], elementsMap)).toEqual([
        [0, 30],
        [50, 0],
        [100, 30],
        [50, 60],
        [50, 30],
      ]);
      expect(
        getElementsCorners([element], elementsMap, {
          boundingBoxCorners: true,
          omitCenter: true,
        }),
      ).toEqual([
        [0, 0],
        [100, 0],
        [0, 60],
        [100, 60],
      ]);
    });

    it("uses the common bounds of multiple elements", () => {
      const a = rect("a", 0, 0, 50, 50);
      const b = rect("b", 100, 100, 50, 50);
      expect(getElementsCorners([a, b], arrayToMap([a, b]))).toEqual([
        [0, 0],
        [150, 0],
        [0, 150],
        [150, 150],
        [75, 75],
      ]);
    });

    it("returns nothing for an empty selection", () => {
      expect(getElementsCorners([], new Map())).toEqual([]);
    });
  });

  describe("getVisibleGaps", () => {
    it("finds horizontal gaps between elements whose vertical ranges overlap", () => {
      const elements = [rect("a", 0, 0), rect("b", 200, 0), rect("c", 400, 50)];
      const { horizontalGaps, verticalGaps } = getVisibleGaps(
        elements,
        [],
        createApp().state,
        arrayToMap(elements),
      );

      expect(verticalGaps).toEqual([]);
      expect(horizontalGaps.map((gap) => gap.length)).toEqual([100, 300, 100]);
      const lastGap = horizontalGaps[2];
      expect(lastGap.startBounds).toEqual([200, 0, 300, 100]);
      expect(lastGap.endBounds).toEqual([400, 50, 500, 150]);
      expect(lastGap.overlap).toEqual([50, 100]);
    });

    it("finds vertical gaps and ignores selected elements", () => {
      const selected = rect("s", 0, 400);
      const elements = [rect("a", 0, 0), rect("b", 20, 300), selected];
      const { horizontalGaps, verticalGaps } = getVisibleGaps(
        elements,
        [selected],
        createApp().state,
        arrayToMap(elements),
      );

      expect(horizontalGaps).toEqual([]);
      expect(verticalGaps).toHaveLength(1);
      expect(verticalGaps[0].length).toBe(200);
      expect(verticalGaps[0].overlap).toEqual([20, 100]);
    });
  });

  describe("getReferenceSnapPoints", () => {
    it("collects the corners of every non-selected visible element", () => {
      const selected = rect("s", 0, 0);
      const elements = [selected, rect("a", 200, 0), rect("b", 400, 0)];
      const points = getReferenceSnapPoints(
        elements,
        [selected],
        createApp().state,
        arrayToMap(elements),
      );
      expect(points).toHaveLength(10);
      expect(points).toContainEqual([200, 0]);
      expect(points).toContainEqual([500, 100]);
      expect(points).not.toContainEqual([0, 0]);
    });
  });

  describe("snapDraggedElements", () => {
    it("returns no offset when snapping is disabled or nothing is selected", () => {
      const element = rect("a", 0, 0);
      const app = createApp({ selectedElementIds: {} });
      expect(
        snapDraggedElements(
          [element],
          { x: 5, y: 5 },
          app,
          noModifiers,
          arrayToMap([element]),
        ),
      ).toEqual({ snapOffset: { x: 0, y: 0 }, snapLines: [] });
    });

    it("snaps a dragged element to nearby reference points", () => {
      const selected = rect("s", 0, 0);
      const reference = rect("r", 200, 0);
      const elements = [selected, reference];
      const app = createApp({ selectedElementIds: { s: true } });
      const elementsMap = primeSnapCache(elements, [selected], app.state);

      const { snapOffset, snapLines } = snapDraggedElements(
        elements,
        { x: 95, y: 3 },
        app,
        noModifiers,
        elementsMap,
      );

      expect(snapOffset).toEqual({ x: 5, y: -3 });
      expect(snapLines.length).toBeGreaterThan(0);
      expect(snapLines.every((line) => line.type === "points")).toBe(true);
    });

    it("snaps to an equal gap next to existing elements", () => {
      const selected = rect("s", 390, 0);
      const elements = [rect("a", 0, 0), rect("b", 200, 0), selected];
      const app = createApp({ selectedElementIds: { s: true } });
      const elementsMap = primeSnapCache(elements, [selected], app.state);

      const { snapOffset, snapLines } = snapDraggedElements(
        elements,
        { x: 5, y: 0 },
        app,
        noModifiers,
        elementsMap,
      );

      expect(snapOffset.x).toBe(5);
      expect(snapLines.some((line) => line.type === "gap")).toBe(true);
    });

    it("does not snap when ctrl/cmd is held in object snap mode", () => {
      const selected = rect("s", 0, 0);
      const elements = [selected, rect("r", 200, 0)];
      const app = createApp({ selectedElementIds: { s: true } });
      const elementsMap = primeSnapCache(elements, [selected], app.state);

      expect(
        snapDraggedElements(
          elements,
          { x: 95, y: 3 },
          app,
          ctrlOrCmd,
          elementsMap,
        ).snapOffset,
      ).toEqual({ x: 0, y: 0 });
    });
  });

  describe("snapResizingElements", () => {
    it("snaps the dragged edge to a reference point", () => {
      const selected = rect("s", 0, 0);
      const elements = [selected, rect("r", 200, 0)];
      const app = createApp({ selectedElementIds: { s: true } });
      primeSnapCache(elements, [selected], app.state);

      const { snapOffset, snapLines } = snapResizingElements(
        [selected],
        [selected],
        app,
        noModifiers,
        { x: 97, y: 0 },
        "e",
      );

      expect(snapOffset.x).toBe(3);
      expect(snapLines.length).toBeGreaterThan(0);
      expect(snapLines.every((line) => line.type === "points")).toBe(true);
    });

    it("snaps corner handles on both axes", () => {
      const selected = rect("s", 0, 0);
      const elements = [selected, rect("r", 200, 200)];
      const app = createApp({ selectedElementIds: { s: true } });
      primeSnapCache(elements, [selected], app.state);

      expect(
        snapResizingElements(
          [selected],
          [selected],
          app,
          noModifiers,
          { x: 96, y: 98 },
          "se",
        ).snapOffset,
      ).toEqual({ x: 4, y: 2 });
    });

    it("does not snap rotated single elements", () => {
      const selected = API.createElement({
        type: "rectangle",
        id: "s",
        angle: 0.5,
      });
      const elements = [selected, rect("r", 200, 0)];
      const app = createApp({ selectedElementIds: { s: true } });
      primeSnapCache(elements, [selected], app.state);
      // drag the rotated bounds' right edge to 3px short of the reference
      const [, , maxX] = getCommonBounds([selected]);

      expect(
        snapResizingElements(
          [selected],
          [selected],
          app,
          noModifiers,
          { x: 197 - maxX, y: 0 },
          "e",
        ),
      ).toEqual({ snapOffset: { x: 0, y: 0 }, snapLines: [] });
    });
  });

  describe("snapNewElement", () => {
    it("snaps the pointer origin of a new element to reference points", () => {
      const newElement = rect("n", 0, 0, 1, 1);
      const elements = [rect("r", 200, 0)];
      const app = createApp();
      primeSnapCache(elements, [newElement], app.state);

      const { snapOffset } = snapNewElement(
        newElement,
        app,
        noModifiers,
        { x: 0, y: 0 },
        { x: 196, y: 3 },
        arrayToMap([newElement, ...elements]),
      );

      expect(snapOffset).toEqual({ x: 4, y: -3 });
    });

    it("returns no snap when snapping is disabled", () => {
      const newElement = rect("n", 0, 0, 1, 1);
      expect(
        snapNewElement(
          newElement,
          createApp({ objectsSnapModeEnabled: false }),
          noModifiers,
          { x: 0, y: 0 },
          { x: 196, y: 3 },
          arrayToMap([newElement]),
        ),
      ).toEqual({ snapOffset: { x: 0, y: 0 }, snapLines: [] });
    });
  });

  describe("getSnapLinesAtPointer", () => {
    it("returns pointer snap lines to the nearest element corners", () => {
      const elements = [rect("r", 200, 0)];
      const { originOffset, snapLines } = getSnapLinesAtPointer(
        elements,
        createApp(),
        { x: 203, y: 52 },
        noModifiers,
        arrayToMap(elements),
      );

      expect(originOffset).toEqual({ x: -3, y: -2 });
      expect(snapLines.length).toBeGreaterThan(0);
      expect(
        snapLines.filter((line) => line.direction === "vertical").length,
      ).toBeGreaterThan(0);
      expect(
        snapLines.filter((line) => line.direction === "horizontal").length,
      ).toBeGreaterThan(0);
    });

    it("returns nothing when the pointer is far from every element", () => {
      const elements = [rect("r", 200, 0)];
      expect(
        getSnapLinesAtPointer(
          elements,
          createApp(),
          { x: 1000, y: 1000 },
          noModifiers,
          arrayToMap(elements),
        ),
      ).toEqual({ originOffset: { x: 0, y: 0 }, snapLines: [] });
    });

    it("returns nothing when snapping is disabled", () => {
      const elements = [rect("r", 200, 0)];
      expect(
        getSnapLinesAtPointer(
          elements,
          createApp(),
          { x: 203, y: 52 },
          ctrlOrCmd,
          arrayToMap(elements),
        ),
      ).toEqual({ originOffset: { x: 0, y: 0 }, snapLines: [] });
    });
  });
});
