import { CaptureUpdateAction } from "@excalidraw/element";

import type {
  ExcalidrawElement,
  NonDeletedExcalidrawElement,
} from "@excalidraw/element/types";

import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { Keyboard } from "../tests/helpers/ui";
import { act, render } from "../tests/test-utils";

import {
  actionRemoveAllElementsFromFrame,
  actionSelectAllElementsInFrame,
  actionWrapSelectionInFrame,
  actionupdateFrameRendering,
} from "./actionFrame";

const { h } = window;

const getElement = (id: string) =>
  h.elements.find((el) => el.id === id)! as NonDeletedExcalidrawElement;

const loadScene = (elements: ExcalidrawElement[]) => {
  act(() => {
    h.app.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER });
  });
};

const createFrameScene = () => {
  const frame = API.createElement({
    type: "frame",
    id: "frame",
    x: 0,
    y: 0,
    width: 400,
    height: 400,
  });
  const rect = API.createElement({
    type: "rectangle",
    id: "rect",
    x: 10,
    y: 10,
    width: 50,
    height: 50,
    frameId: "frame",
  });
  const container = API.createElement({
    type: "rectangle",
    id: "container",
    x: 100,
    y: 100,
    width: 100,
    height: 50,
    frameId: "frame",
    boundElements: [{ id: "label", type: "text" }],
  });
  const label = API.createElement({
    type: "text",
    id: "label",
    text: "hello",
    containerId: "container",
    frameId: "frame",
  });
  const deletedChild = API.createElement({
    type: "rectangle",
    id: "deleted",
    x: 20,
    y: 20,
    width: 10,
    height: 10,
    frameId: "frame",
    isDeleted: true,
  });
  const outside = API.createElement({
    type: "ellipse",
    id: "outside",
    x: 600,
    y: 600,
    width: 50,
    height: 50,
  });
  return [frame, rect, container, label, deletedChild, outside];
};

describe("actionFrame", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  describe("selectAllElementsInFrame", () => {
    it("is enabled only when exactly one frame is selected", () => {
      const elements = createFrameScene();
      API.setElements(elements);

      API.setSelectedElements([getElement("frame")]);
      expect(
        actionSelectAllElementsInFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(true);

      API.setSelectedElements([getElement("frame"), getElement("outside")]);
      expect(
        actionSelectAllElementsInFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);

      API.setSelectedElements([getElement("rect")]);
      expect(
        actionSelectAllElementsInFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);
    });

    it("selects the frame's non-deleted children, excluding bound text", () => {
      API.setElements(createFrameScene());
      API.setSelectedElements([getElement("frame")]);

      API.executeAction(actionSelectAllElementsInFrame);

      expect(h.state.selectedElementIds).toEqual({
        rect: true,
        container: true,
      });
    });

    it("is a no-op when the selection isn't a frame", () => {
      API.setElements(createFrameScene());
      API.setSelectedElements([getElement("rect")]);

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

  describe("removeAllElementsFromFrame", () => {
    it("is enabled only when exactly one frame is selected", () => {
      API.setElements(createFrameScene());

      API.setSelectedElements([getElement("frame")]);
      expect(
        actionRemoveAllElementsFromFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(true);

      API.setSelectedElements([getElement("outside")]);
      expect(
        actionRemoveAllElementsFromFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);
    });

    it("detaches every child from the frame and keeps the frame selected", () => {
      API.setElements(createFrameScene());
      API.setSelectedElements([getElement("frame")]);

      API.executeAction(actionRemoveAllElementsFromFrame);

      expect(getElement("rect").frameId).toBe(null);
      expect(getElement("container").frameId).toBe(null);
      expect(getElement("label").frameId).toBe(null);
      expect(h.state.selectedElementIds).toEqual({ frame: true });
    });

    it("records a single undo entry that restores frame membership", () => {
      loadScene(createFrameScene());
      API.setSelectedElements([getElement("frame")]);
      const undoStackSize = API.getUndoStack().length;

      API.executeAction(actionRemoveAllElementsFromFrame);
      expect(API.getUndoStack().length).toBe(undoStackSize + 1);
      expect(getElement("rect").frameId).toBe(null);

      Keyboard.undo();
      expect(getElement("rect").frameId).toBe("frame");
      expect(getElement("container").frameId).toBe("frame");

      Keyboard.redo();
      expect(getElement("rect").frameId).toBe(null);
    });

    it("is a no-op when the selection isn't a frame", () => {
      API.setElements(createFrameScene());
      API.setSelectedElements([getElement("rect")]);

      const result = actionRemoveAllElementsFromFrame.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        elements: h.elements,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      expect(getElement("rect").frameId).toBe("frame");
    });
  });

  describe("updateFrameRendering", () => {
    it("toggles frame rendering and reports it via checked()", () => {
      const initial = h.state.frameRendering.enabled;
      expect(actionupdateFrameRendering.checked!(h.state)).toBe(initial);

      API.executeAction(actionupdateFrameRendering);
      expect(h.state.frameRendering.enabled).toBe(!initial);
      expect(actionupdateFrameRendering.checked!(h.state)).toBe(!initial);

      API.executeAction(actionupdateFrameRendering);
      expect(h.state.frameRendering.enabled).toBe(initial);
    });

    it("keeps the other frameRendering flags untouched", () => {
      act(() =>
        h.setState({
          frameRendering: {
            enabled: true,
            name: false,
            outline: true,
            clip: false,
          },
        }),
      );

      API.executeAction(actionupdateFrameRendering);

      expect(h.state.frameRendering).toEqual({
        enabled: false,
        name: false,
        outline: true,
        clip: false,
      });
    });
  });

  describe("wrapSelectionInFrame", () => {
    it("is disabled for an empty selection or when a frame is selected", () => {
      API.setElements(createFrameScene());

      API.setSelectedElements([]);
      expect(
        actionWrapSelectionInFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);

      API.setSelectedElements([getElement("frame"), getElement("outside")]);
      expect(
        actionWrapSelectionInFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);

      API.setSelectedElements([getElement("outside")]);
      expect(
        actionWrapSelectionInFrame.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(true);
    });

    it("wraps the selection in a padded frame and selects it", () => {
      const a = API.createElement({
        type: "rectangle",
        id: "a",
        x: 0,
        y: 0,
        width: 100,
        height: 100,
      });
      const b = API.createElement({
        type: "ellipse",
        id: "b",
        x: 200,
        y: 300,
        width: 50,
        height: 50,
      });
      const c = API.createElement({
        type: "rectangle",
        id: "c",
        x: 1000,
        y: 1000,
        width: 10,
        height: 10,
      });
      API.setElements([a, b, c]);
      API.setSelectedElements([a, b]);

      API.executeAction(actionWrapSelectionInFrame);

      const frame = h.elements.find((el) => el.type === "frame")!;
      expect(frame).toBeDefined();
      expect(frame.x).toBe(-16);
      expect(frame.y).toBe(-16);
      expect(frame.width).toBe(250 + 32);
      expect(frame.height).toBe(350 + 32);
      expect(getElement("a").frameId).toBe(frame.id);
      expect(getElement("b").frameId).toBe(frame.id);
      expect(getElement("c").frameId).toBe(null);
      expect(h.state.selectedElementIds).toEqual({ [frame.id]: true });
    });

    it("removes a partially selected group member from the editing group", () => {
      const a = API.createElement({
        type: "rectangle",
        id: "a",
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        groupIds: ["inner", "outer"],
      });
      const b = API.createElement({
        type: "rectangle",
        id: "b",
        x: 200,
        y: 0,
        width: 100,
        height: 100,
        groupIds: ["inner", "outer"],
      });
      API.setElements([a, b]);
      API.setSelectedElements([getElement("a")], "outer");

      API.executeAction(actionWrapSelectionInFrame);

      const frame = h.elements.find((el) => el.type === "frame")!;
      expect(getElement("a").groupIds).toEqual(["inner"]);
      expect(getElement("a").frameId).toBe(frame.id);
      expect(getElement("b").groupIds).toEqual(["inner", "outer"]);
      expect(getElement("b").frameId).toBe(null);
    });

    it("records a single undo entry that removes the frame", () => {
      const a = API.createElement({
        type: "rectangle",
        id: "a",
        x: 0,
        y: 0,
        width: 100,
        height: 100,
      });
      loadScene([a]);
      API.setSelectedElements([getElement("a")]);
      const undoStackSize = API.getUndoStack().length;

      API.executeAction(actionWrapSelectionInFrame);
      expect(API.getUndoStack().length).toBe(undoStackSize + 1);
      const frameId = h.elements.find((el) => el.type === "frame")!.id;

      Keyboard.undo();
      expect(getElement(frameId).isDeleted).toBe(true);
      expect(getElement("a").frameId).toBe(null);

      Keyboard.redo();
      expect(getElement(frameId).isDeleted).toBe(false);
      expect(getElement("a").frameId).toBe(frameId);
    });
  });
});
