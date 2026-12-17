import { arrayToMap } from "@excalidraw/common";

import { getDefaultAppState } from "../appState";
import { API } from "../tests/helpers/api";

import { AppViewport, RIGHT_SIDEBAR_WIDTH } from "./App.viewport";

import type App from "./App";
import type { AppState } from "../types";

const createApp = (
  elements = [API.createElement({ type: "rectangle", id: "rect" })],
  formFactor = "desktop",
) => {
  const app = {
    state: {
      ...getDefaultAppState(),
      width: 1000,
      height: 800,
      scrollX: 0,
      scrollY: 0,
      scrollConstraints: null,
    } as AppState,
    editorInterface: { formFactor },
    scene: { getNonDeletedElementsMap: () => arrayToMap(elements) },
    requestUnfollow: vi.fn(),
    unmounted: false,
    setState: vi.fn((update: any) => {
      const next =
        typeof update === "function" ? update(app.state, {}) : update;
      if (next) {
        Object.assign(app.state, next);
      }
    }),
  };
  return app;
};

const createViewport = (
  app: ReturnType<typeof createApp>,
  container: HTMLDivElement | null = null,
  stylesPanelMode: "full" | "compact" = "full",
) =>
  new AppViewport(app as unknown as App, {
    getContainer: () => container,
    getStylesPanelMode: () => stylesPanelMode as any,
    isGestureActive: () => false,
  });

const uiNode = (
  dock: "top" | "bottom" | "side",
  rect: { top: number; left: number; width: number; height: number },
  name?: string,
) => {
  const node = document.createElement("div");
  node.dataset.viewportUi = dock;
  if (name) {
    node.dataset.viewportUiName = name;
  }
  node.getBoundingClientRect = () =>
    ({
      ...rect,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
    } as DOMRect);
  return node;
};

describe("AppViewport", () => {
  describe("getOffsets", () => {
    it("pads the viewport by default when no UI is rendered", () => {
      const viewport = createViewport(createApp());
      expect(viewport.getOffsets()).toEqual({
        top: 24,
        right: 24,
        bottom: 24,
        left: 24,
      });
      expect(
        viewport.getOffsets({ padding: 0, paddingTop: 10, left: 5 }),
      ).toEqual({ top: 10, right: 0, bottom: 0, left: 5 });
    });

    it("measures docked UI relative to the editor container", () => {
      const container = document.createElement("div");
      container.getBoundingClientRect = () =>
        ({ top: 100, left: 50, width: 1000, height: 800 } as DOMRect);
      container.append(
        uiNode("top", { top: 100, left: 50, width: 1000, height: 60 }),
        uiNode("bottom", { top: 850, left: 50, width: 1000, height: 50 }),
        uiNode(
          "side",
          { top: 200, left: 50, width: 200, height: 300 },
          "stylesPanel",
        ),
        uiNode("side", { top: 200, left: 750, width: 300, height: 300 }),
      );

      expect(
        createViewport(createApp(), container).getOffsets({ padding: 0 }),
      ).toEqual({ top: 60, right: 300, bottom: 50, left: 200 });
    });

    it("reserves space for hidden surfaces using fallbacks or last measurements", () => {
      const app = createApp();
      const container = document.createElement("div");
      const stylesPanel = uiNode(
        "side",
        { top: 0, left: 0, width: 180, height: 300 },
        "stylesPanel",
      );
      container.append(stylesPanel);
      const viewport = createViewport(app, container, "compact");
      const reserve = { stylesPanel: true, sidebar: true };

      viewport.getOffsets();
      stylesPanel.remove();

      expect(viewport.getOffsets({ padding: 0, reserve })).toEqual({
        top: 0,
        right: RIGHT_SIDEBAR_WIDTH,
        bottom: 0,
        left: 180,
      });

      viewport.invalidateUIOffset("stylesPanel");
      expect(viewport.getOffsets({ padding: 0, reserve }).left).toBe(64);
    });

    it("does not reserve surfaces on phones", () => {
      const viewport = createViewport(createApp(undefined, "phone"));
      expect(
        viewport.getOffsets({
          padding: 0,
          reserve: { stylesPanel: true, sidebar: true },
        }),
      ).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    });
  });

  describe("resolveOffsets", () => {
    it("passes static offsets through and fills the rest from the UI", () => {
      const viewport = createViewport(createApp());
      expect(viewport.resolveOffsets(undefined)).toBeUndefined();
      expect(viewport.resolveOffsets({ top: 5 })).toEqual({ top: 5 });
      expect(viewport.resolveOffsets({ top: 5, ui: { padding: 10 } })).toEqual({
        top: 5,
        right: 10,
        bottom: 10,
        left: 10,
      });
      expect(viewport.resolveOffsets({ ui: true })).toEqual({
        top: 24,
        right: 24,
        bottom: 24,
        left: 24,
      });
    });
  });

  describe("setViewport", () => {
    it("centers an element target immediately when animation is off", () => {
      const app = createApp();
      app.state.shouldCacheIgnoreZoom = true;
      createViewport(app).setViewport({ target: "rect", animation: false });

      const { scrollX, scrollY, zoom, shouldCacheIgnoreZoom } = app.state;
      expect(shouldCacheIgnoreZoom).toBe(false);
      expect((50 + scrollX) * zoom.value).toBeCloseTo(500);
      expect((50 + scrollY) * zoom.value).toBeCloseTo(400);
    });

    it("centers an area target", () => {
      const app = createApp();
      createViewport(app).setViewport({
        target: { x: 1000, y: 2000, width: 200, height: 100 },
        animation: false,
      });

      const { scrollX, scrollY, zoom } = app.state;
      expect((1100 + scrollX) * zoom.value).toBeCloseTo(500);
      expect((2050 + scrollY) * zoom.value).toBeCloseTo(400);
    });

    it("ignores unknown element targets", () => {
      const app = createApp();
      createViewport(app).setViewport({ target: "missing", animation: false });
      expect(app.setState).not.toHaveBeenCalled();
    });

    it("clears constraints when reset", () => {
      const app = createApp();
      app.state.scrollConstraints = {} as AppState["scrollConstraints"];
      app.state.shouldCacheIgnoreZoom = true;
      createViewport(app).setViewport(null);
      expect(app.state.scrollConstraints).toBeNull();
      expect(app.state.shouldCacheIgnoreZoom).toBe(false);
    });
  });

  describe("translate", () => {
    it("applies user-driven viewport updates and unfollows", () => {
      const app = createApp();
      const viewport = createViewport(app);

      expect(viewport.translate({ scrollX: 42, scrollY: -7 })).toBe(true);
      expect(app.state.scrollX).toBe(42);
      expect(app.state.scrollY).toBe(-7);
      expect(app.requestUnfollow).toHaveBeenCalled();
      expect(viewport.isAnimating).toBe(false);
      expect(viewport.isLockedTransitionPending).toBe(false);
    });

    it("leaves the viewport untouched without constraints", () => {
      const app = createApp();
      const viewport = createViewport(app);
      viewport.constrain();
      viewport.releaseOverscroll();
      expect(app.state.scrollX).toBe(0);
      expect(app.state.scrollY).toBe(0);
    });
  });
});
