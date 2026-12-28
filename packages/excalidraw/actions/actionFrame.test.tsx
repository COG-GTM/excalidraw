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

const setupFrameScene = () => {
  const frame = API.createElement({
    type: "frame",
    id: "frame",
    x: 0,
    y: 0,
    width: 400,
    height: 400,
  });
  const rect = API.createElement({
    id: "rect",
    x: 10,
    y: 10,
    width: 50,
    height: 50,
    frameId: frame.id,
    boundElements: [{ id: "boundText", type: "text" }],
  });
  const boundText = API.createElement({
    type: "text",
    id: "boundText",
    text: "hi",
    containerId: rect.id,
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
  const deleted = API.createElement({
    id: "deleted",
    x: 200,
    y: 200,
    width: 20,
    height: 20,
    frameId: frame.id,
    isDeleted: true,
  });
  const outside = API.createElement({
    id: "outside",
    x: 600,
    y: 600,
    width: 20,
    height: 20,
  });
  const elements = [rect, boundText, ellipse, deleted, outside, frame];
  API.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER });
  return { frame, rect, boundText, ellipse, deleted, outside };
};

const getById = (id: string) => h.elements.find((el) => el.id === id)!;

describe("actionFrame", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  describe("actionSelectAllElementsInFrame", () => {
    it("is enabled only when exactly one frame is selected", () => {
      const { frame, rect } = setupFrameScene();

      API.setSelectedElements([frame]);
      expect(
        actionSelectAllElementsInFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(true);

      API.setSelectedElements([rect]);
      expect(
        actionSelectAllElementsInFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);

      API.setSelectedElements([frame, rect]);
      expect(
        actionSelectAllElementsInFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);
    });

    it("selects non-deleted frame children, excluding bound text", () => {
      const { frame, rect, ellipse } = setupFrameScene();
      API.setSelectedElements([frame]);

      API.executeAction(actionSelectAllElementsInFrame);

      expect(h.state.selectedElementIds).toEqual({
        [rect.id]: true,
        [ellipse.id]: true,
      });
    });

    it("is a no-op when the selected element is not a frame", () => {
      const { rect } = setupFrameScene();
      API.setSelectedElements([rect]);

      const result = actionSelectAllElementsInFrame.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        elements: h.elements,
        appState: h.state,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });
  });

  describe("actionRemoveAllElementsFromFrame", () => {
    it("is enabled only when exactly one frame is selected", () => {
      const { frame, outside } = setupFrameScene();

      API.setSelectedElements([frame]);
      expect(
        actionRemoveAllElementsFromFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(true);

      API.setSelectedElements([outside]);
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
      const { frame, rect, ellipse, boundText } = setupFrameScene();
      API.setSelectedElements([frame]);

      API.executeAction(actionRemoveAllElementsFromFrame);

      expect(getById(rect.id).frameId).toBe(null);
      expect(getById(ellipse.id).frameId).toBe(null);
      expect(getById(boundText.id).frameId).toBe(null);
      expect(getById(frame.id).isDeleted).toBe(false);
      expect(h.state.selectedElementIds).toEqual({ [frame.id]: true });
    });

    it("records a single undo entry that restores frame membership", () => {
      const { frame, rect, ellipse } = setupFrameScene();
      API.setSelectedElements([frame]);
      const undoStackSize = h.history.undoStack.length;

      API.executeAction(actionRemoveAllElementsFromFrame);
      expect(h.history.undoStack.length).toBe(undoStackSize + 1);

      Keyboard.undo();
      expect(getById(rect.id).frameId).toBe(frame.id);
      expect(getById(ellipse.id).frameId).toBe(frame.id);
    });

    it("is a no-op when the selected element is not a frame", () => {
      const { rect } = setupFrameScene();
      API.setSelectedElements([rect]);

      const result = actionRemoveAllElementsFromFrame.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        elements: h.elements,
        appState: h.state,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      expect(getById(rect.id).frameId).toBe("frame");
    });
  });

  describe("actionupdateFrameRendering", () => {
    it("toggles frameRendering.enabled and reports it via checked", () => {
      expect(h.state.frameRendering.enabled).toBe(true);
      expect(actionupdateFrameRendering.checked!(h.state)).toBe(true);

      API.executeAction(actionupdateFrameRendering);
      expect(h.state.frameRendering.enabled).toBe(false);
      expect(actionupdateFrameRendering.checked!(h.state)).toBe(false);

      API.executeAction(actionupdateFrameRendering);
      expect(h.state.frameRendering.enabled).toBe(true);
    });

    it("preserves other frameRendering flags and is allowed in view mode", () => {
      const before = { ...h.state.frameRendering };

      API.executeAction(actionupdateFrameRendering);

      expect(h.state.frameRendering).toEqual({
        ...before,
        enabled: !before.enabled,
      });
      expect(actionupdateFrameRendering.viewMode).toBe(true);
    });
  });

  describe("actionWrapSelectionInFrame", () => {
    it("is disabled with no selection or when a frame is selected", () => {
      const { frame, outside } = setupFrameScene();

      API.setSelectedElements([]);
      expect(
        actionWrapSelectionInFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);

      API.setSelectedElements([frame, outside]);
      expect(
        actionWrapSelectionInFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);

      API.setSelectedElements([outside]);
      expect(
        actionWrapSelectionInFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(true);
    });

    it("creates a padded frame around the selection and selects it", () => {
      const a = API.createElement({ id: "a", x: 100, y: 100, width: 50 });
      const b = API.createElement({
        id: "b",
        x: 200,
        y: 250,
        width: 30,
        height: 40,
      });
      API.updateScene({
        elements: [a, b],
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      API.setSelectedElements([a, b]);

      API.executeAction(actionWrapSelectionInFrame);

      const frames = h.elements.filter((el) => el.type === "frame");
      expect(frames).toHaveLength(1);
      const frame = frames[0];
      expect(frame).toMatchObject({
        x: 84,
        y: 84,
        width: 230 - 100 + 32,
        height: 290 - 100 + 32,
      });
      expect(getById("a").frameId).toBe(frame.id);
      expect(getById("b").frameId).toBe(frame.id);
      expect(h.state.selectedElementIds).toEqual({ [frame.id]: true });
    });

    it("removes a partially selected group member from the editing group", () => {
      const a = API.createElement({ id: "a", groupIds: ["g1"] });
      const b = API.createElement({ id: "b", x: 200, groupIds: ["g1"] });
      API.updateScene({
        elements: [a, b],
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      API.setSelectedElements([a], "g1");
      expect(h.state.editingGroupId).toBe("g1");

      API.executeAction(actionWrapSelectionInFrame);

      const frame = h.elements.find((el) => el.type === "frame")!;
      expect(getById("a").groupIds).toEqual([]);
      expect(getById("a").frameId).toBe(frame.id);
      expect(getById("b").groupIds).toEqual(["g1"]);
      expect(getById("b").frameId).toBe(null);
    });

    it("undo removes the created frame in a single step", () => {
      const a = API.createElement({ id: "a" });
      API.updateScene({
        elements: [a],
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      API.setSelectedElements([a]);
      const undoStackSize = h.history.undoStack.length;

      API.executeAction(actionWrapSelectionInFrame);
      expect(h.history.undoStack.length).toBe(undoStackSize + 1);

      Keyboard.undo();
      const frame = h.elements.find((el) => el.type === "frame")!;
      expect(frame.isDeleted).toBe(true);
      expect(getById("a").frameId).toBe(null);
    });
  });
});
