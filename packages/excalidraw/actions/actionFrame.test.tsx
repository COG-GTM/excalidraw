import React from "react";

import { CaptureUpdateAction } from "@excalidraw/element";

import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { Keyboard } from "../tests/helpers/ui";
import { render } from "../tests/test-utils";

import {
  actionRemoveAllElementsFromFrame,
  actionSelectAllElementsInFrame,
  actionupdateFrameRendering,
  actionWrapSelectionInFrame,
} from "./actionFrame";

const { h } = window;

const getSceneElement = <T extends { id: string }>(element: T): T => {
  const sceneElement = h.app.scene
    .getElementsMapIncludingDeleted()
    .get(element.id);
  expect(sceneElement).toBeDefined();
  return sceneElement as unknown as T;
};

const setupFrameWithChildren = () => {
  const frame = API.createElement({
    type: "frame",
    id: "frame",
    x: 0,
    y: 0,
    width: 300,
    height: 300,
  });
  const rect = API.createElement({
    type: "rectangle",
    id: "rect",
    x: 10,
    y: 10,
    width: 50,
    height: 50,
    frameId: frame.id,
  });
  const ellipse = API.createElement({
    type: "ellipse",
    id: "ellipse",
    x: 100,
    y: 100,
    width: 50,
    height: 50,
    frameId: frame.id,
  });
  const outside = API.createElement({
    type: "rectangle",
    id: "outside",
    x: 500,
    y: 500,
    width: 50,
    height: 50,
  });
  return { frame, rect, ellipse, outside };
};

describe("actionFrame", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  describe("selectAllElementsInFrame", () => {
    it("is enabled only when exactly one frame-like element is selected", () => {
      const { frame, rect, outside } = setupFrameWithChildren();
      const magicFrame = API.createElement({
        type: "magicframe",
        x: 600,
        y: 600,
        width: 100,
        height: 100,
      });
      API.setElements([frame, rect, outside, magicFrame]);

      const predicate = () =>
        actionSelectAllElementsInFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        );

      API.setSelectedElements([frame]);
      expect(predicate()).toBe(true);

      API.setSelectedElements([magicFrame]);
      expect(predicate()).toBe(true);

      API.setSelectedElements([rect]);
      expect(predicate()).toBe(false);

      API.setSelectedElements([frame, outside]);
      expect(predicate()).toBe(false);

      API.clearSelection();
      expect(predicate()).toBe(false);
    });

    it("selects all frame children (excluding outside elements)", () => {
      const { frame, rect, ellipse, outside } = setupFrameWithChildren();
      API.setElements([frame, rect, ellipse, outside]);
      API.setSelectedElements([frame]);

      API.executeAction(actionSelectAllElementsInFrame);

      expect(h.state.selectedElementIds).toEqual({
        [rect.id]: true,
        [ellipse.id]: true,
      });
    });

    it("skips deleted children and bound text of containers", () => {
      const { frame, rect } = setupFrameWithChildren();
      const deleted = API.createElement({
        type: "rectangle",
        x: 20,
        y: 20,
        frameId: frame.id,
        isDeleted: true,
      });
      const container = API.createElement({
        type: "rectangle",
        id: "container",
        x: 100,
        y: 100,
        width: 100,
        height: 50,
        frameId: frame.id,
        boundElements: [{ type: "text", id: "boundText" }],
      });
      const boundText = API.createElement({
        type: "text",
        id: "boundText",
        text: "hello",
        containerId: container.id,
        frameId: frame.id,
      });
      API.setElements([frame, rect, deleted, container, boundText]);
      API.setSelectedElements([frame]);

      API.executeAction(actionSelectAllElementsInFrame);

      expect(h.state.selectedElementIds).toEqual({
        [rect.id]: true,
        [container.id]: true,
      });
    });

    it("captures history immediately for frames and eventually otherwise", () => {
      const { frame, rect } = setupFrameWithChildren();
      API.setElements([frame, rect]);

      API.setSelectedElements([frame]);
      const frameResult = actionSelectAllElementsInFrame.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );
      expect(frameResult).toMatchObject({
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });

      API.setSelectedElements([rect]);
      const appState = h.state;
      const nonFrameResult = actionSelectAllElementsInFrame.perform(
        h.app.scene.getElementsIncludingDeleted(),
        appState,
        null,
        h.app,
      );
      expect(nonFrameResult).toEqual({
        elements: h.elements,
        appState,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });
  });

  describe("removeAllElementsFromFrame", () => {
    it("is enabled only when exactly one frame is selected", () => {
      const { frame, rect } = setupFrameWithChildren();
      API.setElements([frame, rect]);

      API.setSelectedElements([frame]);
      expect(
        actionRemoveAllElementsFromFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(true);

      API.setSelectedElements([rect]);
      expect(
        actionRemoveAllElementsFromFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);
    });

    it("detaches all children from the frame and keeps the frame selected", () => {
      const { frame, rect, ellipse, outside } = setupFrameWithChildren();
      API.setElements([frame, rect, ellipse, outside]);
      API.setSelectedElements([frame]);

      API.executeAction(actionRemoveAllElementsFromFrame);

      expect(h.elements.find((el) => el.id === rect.id)!.frameId).toBe(null);
      expect(h.elements.find((el) => el.id === ellipse.id)!.frameId).toBe(null);
      expect(h.elements.find((el) => el.id === frame.id)!.isDeleted).toBe(
        false,
      );
      expect(h.state.selectedElementIds).toEqual({ [frame.id]: true });
    });

    it("is a no-op when the selection is not a frame", () => {
      const { frame, rect } = setupFrameWithChildren();
      API.setElements([frame, rect]);
      API.setSelectedElements([rect]);

      const appState = h.state;
      const result = actionRemoveAllElementsFromFrame.perform(
        h.app.scene.getElementsIncludingDeleted(),
        appState,
        null,
        h.app,
      );

      expect(result).toEqual({
        elements: h.elements,
        appState,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      expect(h.elements.find((el) => el.id === rect.id)!.frameId).toBe(
        frame.id,
      );
    });

    it("can be undone and redone", () => {
      const { frame, rect } = setupFrameWithChildren();
      API.updateScene({
        elements: [frame, rect],
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      API.setSelectedElements([frame]);

      API.executeAction(actionRemoveAllElementsFromFrame);
      expect(getSceneElement(rect).frameId).toBe(null);

      Keyboard.undo();
      expect(getSceneElement(rect).frameId).toBe(frame.id);

      Keyboard.redo();
      expect(getSceneElement(rect).frameId).toBe(null);
    });
  });

  describe("updateFrameRendering", () => {
    it("toggles frame rendering and reports it via checked", () => {
      API.updateScene({
        appState: {
          frameRendering: {
            enabled: true,
            name: false,
            outline: true,
            clip: false,
          },
        },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      const initial = h.state.frameRendering.enabled;
      expect(actionupdateFrameRendering.checked!(h.state)).toBe(initial);

      API.executeAction(actionupdateFrameRendering);
      expect(h.state.frameRendering.enabled).toBe(!initial);
      expect(actionupdateFrameRendering.checked!(h.state)).toBe(!initial);
      // other frameRendering flags are preserved
      expect(h.state.frameRendering).toEqual({
        enabled: false,
        name: false,
        outline: true,
        clip: false,
      });

      API.executeAction(actionupdateFrameRendering);
      expect(h.state.frameRendering).toEqual({
        enabled: true,
        name: false,
        outline: true,
        clip: false,
      });
    });

    it("is available in view mode", () => {
      expect(actionupdateFrameRendering.viewMode).toBe(true);
    });
  });

  describe("wrapSelectionInFrame", () => {
    it("is enabled only for non-empty selections without frames", () => {
      const { frame, outside } = setupFrameWithChildren();
      const other = API.createElement({ type: "ellipse", x: 700, y: 700 });
      API.setElements([frame, outside, other]);

      const predicate = () =>
        actionWrapSelectionInFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        );

      API.clearSelection();
      expect(predicate()).toBe(false);

      API.setSelectedElements([outside, other]);
      expect(predicate()).toBe(true);

      API.setSelectedElements([outside, frame]);
      expect(predicate()).toBe(false);
    });

    it("creates a padded frame around the selection and adds elements to it", () => {
      const a = API.createElement({
        type: "rectangle",
        id: "a",
        x: 100,
        y: 100,
        width: 50,
        height: 50,
      });
      const b = API.createElement({
        type: "rectangle",
        id: "b",
        x: 200,
        y: 250,
        width: 100,
        height: 50,
      });
      API.setElements([a, b]);
      API.setSelectedElements([a, b]);

      API.executeAction(actionWrapSelectionInFrame);

      const frames = h.elements.filter((el) => el.type === "frame");
      expect(frames).toHaveLength(1);
      const frame = frames[0];
      expect(frame.x).toBe(100 - 16);
      expect(frame.y).toBe(100 - 16);
      expect(frame.width).toBe(200 + 32);
      expect(frame.height).toBe(200 + 32);
      expect(getSceneElement(a).frameId).toBe(frame.id);
      expect(getSceneElement(b).frameId).toBe(frame.id);
      expect(h.state.selectedElementIds).toEqual({ [frame.id]: true });
    });

    it("removes partially selected group members from the editing group", () => {
      // groupIds are ordered innermost -> outermost
      const a = API.createElement({
        type: "rectangle",
        id: "a",
        x: 0,
        y: 0,
        groupIds: ["inner", "outer"],
      });
      const c = API.createElement({
        type: "rectangle",
        id: "c",
        x: 0,
        y: 100,
        groupIds: ["inner", "outer"],
      });
      const b = API.createElement({
        type: "rectangle",
        id: "b",
        x: 200,
        y: 0,
        groupIds: ["outer"],
      });
      API.setElements([a, c, b]);
      API.setSelectedElements([a, c], "outer");

      API.executeAction(actionWrapSelectionInFrame);

      const frame = h.elements.find((el) => el.type === "frame")!;
      // the selected subgroup stays grouped inside the new frame
      expect(getSceneElement(a).groupIds).toEqual(["inner"]);
      expect(getSceneElement(c).groupIds).toEqual(["inner"]);
      expect(getSceneElement(a).frameId).toBe(frame.id);
      expect(getSceneElement(c).frameId).toBe(frame.id);
      // non-selected group member is untouched
      expect(getSceneElement(b).groupIds).toEqual(["outer"]);
      expect(getSceneElement(b).frameId).toBe(null);
    });

    it("adds the bound text of a selected container to the new frame", () => {
      const container = API.createElement({
        type: "rectangle",
        id: "container",
        x: 100,
        y: 100,
        width: 100,
        height: 50,
        boundElements: [{ type: "text", id: "boundText" }],
      });
      const boundText = API.createElement({
        type: "text",
        id: "boundText",
        text: "hello",
        x: 110,
        y: 110,
        containerId: container.id,
      });
      API.setElements([container, boundText]);
      API.setSelectedElements([container]);

      API.executeAction(actionWrapSelectionInFrame);

      const frame = h.elements.find((el) => el.type === "frame")!;
      expect(getSceneElement(container).frameId).toBe(frame.id);
      expect(getSceneElement(boundText).frameId).toBe(frame.id);
    });

    it("records a single undoable entry", () => {
      const a = API.createElement({ type: "rectangle", x: 0, y: 0 });
      API.updateScene({
        elements: [a],
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      API.setSelectedElements([a]);
      const undoStackSize = API.getUndoStack().length;

      API.executeAction(actionWrapSelectionInFrame);
      expect(API.getUndoStack().length).toBe(undoStackSize + 1);
      const frame = h.elements.find((el) => el.type === "frame")!;
      expect(frame.isDeleted).toBe(false);

      Keyboard.undo();
      expect(getSceneElement(frame).isDeleted).toBe(true);
      expect(getSceneElement(a).frameId).toBe(null);
    });
  });
});
