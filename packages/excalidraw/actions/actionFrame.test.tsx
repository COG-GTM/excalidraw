import { CaptureUpdateAction, newElementWith } from "@excalidraw/element";

import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { Keyboard } from "../tests/helpers/ui";
import { render } from "../tests/test-utils";

import {
  actionRemoveAllElementsFromFrame,
  actionSelectAllElementsInFrame,
  actionWrapSelectionInFrame,
  actionupdateFrameRendering,
} from "./actionFrame";

const { h } = window;

const setupFrameWithChildren = () => {
  const frame = API.createElement({
    type: "frame",
    x: 0,
    y: 0,
    width: 300,
    height: 300,
  });
  const rect = API.createElement({
    type: "rectangle",
    x: 10,
    y: 10,
    width: 50,
    height: 50,
    frameId: frame.id,
  });
  const container = API.createElement({
    type: "rectangle",
    x: 100,
    y: 100,
    width: 80,
    height: 40,
    frameId: frame.id,
    boundElements: [{ type: "text", id: "boundText" }],
  });
  const boundText = API.createElement({
    type: "text",
    id: "boundText",
    text: "hi",
    containerId: container.id,
    frameId: frame.id,
  });
  const outside = API.createElement({
    type: "rectangle",
    x: 500,
    y: 500,
    width: 50,
    height: 50,
  });
  API.setElements([frame, rect, container, boundText, outside]);
  return { frame, rect, container, boundText, outside };
};

describe("actionFrame", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  describe("selectAllElementsInFrame", () => {
    it("predicate is true only when a single frame is selected", () => {
      const { frame, rect } = setupFrameWithChildren();

      API.setSelectedElements([frame]);
      expect(
        actionSelectAllElementsInFrame.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(true);

      API.setSelectedElements([rect]);
      expect(
        actionSelectAllElementsInFrame.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);

      API.setSelectedElements([frame, rect]);
      expect(
        actionSelectAllElementsInFrame.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);
    });

    it("selects frame children, excluding bound text and outside elements", () => {
      const { frame, rect, container } = setupFrameWithChildren();
      API.setSelectedElements([frame]);

      API.executeAction(actionSelectAllElementsInFrame);

      expect(h.state.selectedElementIds).toEqual({
        [rect.id]: true,
        [container.id]: true,
      });
    });

    it("ignores deleted frame children", () => {
      const { frame, rect, container } = setupFrameWithChildren();
      API.setElements(
        h.elements.map((el) =>
          el.id === rect.id ? newElementWith(el, { isDeleted: true }) : el,
        ),
      );
      API.setSelectedElements([frame]);

      API.executeAction(actionSelectAllElementsInFrame);

      expect(h.state.selectedElementIds).toEqual({ [container.id]: true });
    });

    it("is a no-op when the selection is empty or not a frame", () => {
      const { rect } = setupFrameWithChildren();
      API.setSelectedElements([rect]);

      const result = actionSelectAllElementsInFrame.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toEqual({
        elements: h.elements,
        appState: h.state,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });

      API.setSelectedElements([]);
      expect(
        actionSelectAllElementsInFrame.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        ),
      ).toEqual({
        elements: h.elements,
        appState: h.state,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });
  });

  describe("removeAllElementsFromFrame", () => {
    it("predicate requires a single selected frame", () => {
      const { frame, outside } = setupFrameWithChildren();

      API.setSelectedElements([frame]);
      expect(
        actionRemoveAllElementsFromFrame.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(true);

      API.setSelectedElements([outside]);
      expect(
        actionRemoveAllElementsFromFrame.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);
    });

    it("detaches every child from the frame and keeps the frame selected", () => {
      const { frame, rect, container, boundText } = setupFrameWithChildren();
      API.setSelectedElements([frame]);

      API.executeAction(actionRemoveAllElementsFromFrame);

      for (const id of [rect.id, container.id, boundText.id]) {
        expect(h.elements.find((el) => el.id === id)!.frameId).toBe(null);
      }
      expect(h.elements.find((el) => el.id === frame.id)!.isDeleted).toBe(
        false,
      );
      expect(h.state.selectedElementIds).toEqual({ [frame.id]: true });
    });

    it("is a no-op when the selection is empty or not a frame", () => {
      const { rect } = setupFrameWithChildren();
      API.setSelectedElements([rect]);

      const result = actionRemoveAllElementsFromFrame.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toEqual({
        elements: h.elements,
        appState: h.state,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });

      API.setSelectedElements([]);
      expect(
        actionRemoveAllElementsFromFrame.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        ),
      ).toEqual({
        elements: h.elements,
        appState: h.state,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      expect(h.elements.find((el) => el.id === rect.id)!.frameId).not.toBe(
        null,
      );
    });
  });

  describe("updateFrameRendering", () => {
    it("toggles frameRendering.enabled and preserves other flags", () => {
      const initial = h.state.frameRendering;
      expect(actionupdateFrameRendering.checked!(h.state)).toBe(
        initial.enabled,
      );

      API.executeAction(actionupdateFrameRendering);
      expect(h.state.frameRendering).toEqual({
        ...initial,
        enabled: !initial.enabled,
      });
      expect(actionupdateFrameRendering.checked!(h.state)).toBe(
        !initial.enabled,
      );

      API.executeAction(actionupdateFrameRendering);
      expect(h.state.frameRendering).toEqual(initial);
    });

    it("is available in view mode", () => {
      expect(actionupdateFrameRendering.viewMode).toBe(true);
    });
  });

  describe("wrapSelectionInFrame", () => {
    it("predicate requires a non-empty selection without frames", () => {
      const { frame, rect, outside } = setupFrameWithChildren();

      API.setSelectedElements([]);
      expect(
        actionWrapSelectionInFrame.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);

      API.setSelectedElements([outside]);
      expect(
        actionWrapSelectionInFrame.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(true);

      API.setSelectedElements([frame, rect]);
      expect(
        actionWrapSelectionInFrame.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);
    });

    it("wraps selection in a padded frame and selects it", () => {
      const a = API.createElement({
        type: "rectangle",
        x: 100,
        y: 100,
        width: 50,
        height: 50,
      });
      const b = API.createElement({
        type: "ellipse",
        x: 200,
        y: 250,
        width: 100,
        height: 50,
      });
      API.setElements([a, b]);
      API.setSelectedElements([a, b]);

      API.executeAction(actionWrapSelectionInFrame);

      const frame = h.elements.find((el) => el.type === "frame")!;
      expect(frame).toBeDefined();
      expect(frame.x).toBe(100 - 16);
      expect(frame.y).toBe(100 - 16);
      expect(frame.width).toBe(200 + 32);
      expect(frame.height).toBe(200 + 32);
      expect(h.elements.find((el) => el.id === a.id)!.frameId).toBe(frame.id);
      expect(h.elements.find((el) => el.id === b.id)!.frameId).toBe(frame.id);
      expect(h.state.selectedElementIds).toEqual({ [frame.id]: true });
    });

    it("removes a partially selected group member from the editing group", () => {
      const a = API.createElement({
        type: "rectangle",
        x: 0,
        y: 0,
        width: 50,
        height: 50,
        groupIds: ["inner", "outer"],
      });
      const b = API.createElement({
        type: "rectangle",
        x: 100,
        y: 0,
        width: 50,
        height: 50,
        groupIds: ["inner", "outer"],
      });
      API.setElements([a, b]);
      API.setAppState({
        editingGroupId: "outer",
        selectedElementIds: { [a.id]: true },
        selectedGroupIds: {},
      });

      API.executeAction(actionWrapSelectionInFrame);

      const frame = h.elements.find((el) => el.type === "frame")!;
      const nextA = h.elements.find((el) => el.id === a.id)!;
      const nextB = h.elements.find((el) => el.id === b.id)!;
      expect(nextA.groupIds).toEqual(["inner"]);
      expect(nextA.frameId).toBe(frame.id);
      expect(nextB.groupIds).toEqual(["inner", "outer"]);
      expect(nextB.frameId).toBe(null);
    });

    it("records a single undoable history entry", () => {
      const a = API.createElement({
        type: "rectangle",
        x: 0,
        y: 0,
        width: 50,
        height: 50,
      });
      API.updateScene({
        elements: [a],
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      API.setSelectedElements([a]);
      const undoStackBefore = API.getUndoStack().length;

      API.executeAction(actionWrapSelectionInFrame);

      expect(API.getUndoStack().length).toBe(undoStackBefore + 1);
      const frameId = h.elements.find((el) => el.type === "frame")!.id;

      Keyboard.undo();
      expect(h.elements.find((el) => el.id === frameId)!.isDeleted).toBe(true);
      expect(h.elements.find((el) => el.id === a.id)!.frameId).toBe(null);

      Keyboard.redo();
      expect(h.elements.find((el) => el.id === frameId)!.isDeleted).toBe(false);
      expect(h.elements.find((el) => el.id === a.id)!.frameId).toBe(frameId);
    });
  });
});
