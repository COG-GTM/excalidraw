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
    id: "rect",
    x: 10,
    y: 10,
    frameId: "frame",
    boundElements: [{ id: "boundText", type: "text" }],
  });
  const boundText = API.createElement({
    type: "text",
    id: "boundText",
    text: "hello",
    containerId: "rect",
    frameId: "frame",
  });
  const ellipse = API.createElement({
    type: "ellipse",
    id: "ellipse",
    x: 150,
    y: 150,
    frameId: "frame",
  });
  const deleted = API.createElement({
    id: "deleted",
    x: 200,
    y: 200,
    frameId: "frame",
    isDeleted: true,
  });
  const outside = API.createElement({ id: "outside", x: 600, y: 600 });

  API.updateScene({
    elements: [frame, rect, boundText, ellipse, deleted, outside],
    captureUpdate: CaptureUpdateAction.NEVER,
  });

  return { frame, rect, boundText, ellipse, deleted, outside };
};

beforeEach(async () => {
  await render(<Excalidraw handleKeyboardGlobally={true} />);
});

describe("actionSelectAllElementsInFrame", () => {
  it("is enabled only when exactly one frame-like element is selected", () => {
    const { frame, rect, outside } = createFrameScene();

    API.setSelectedElements([frame]);
    expect(
      actionSelectAllElementsInFrame.predicate!(h.elements, h.state, {}, h.app),
    ).toBe(true);

    API.setSelectedElements([rect]);
    expect(
      actionSelectAllElementsInFrame.predicate!(h.elements, h.state, {}, h.app),
    ).toBe(false);

    API.setSelectedElements([frame, outside]);
    expect(
      actionSelectAllElementsInFrame.predicate!(h.elements, h.state, {}, h.app),
    ).toBe(false);
  });

  it("is enabled for a selected magic frame", () => {
    const magicFrame = API.createElement({ type: "magicframe", id: "magic" });
    API.updateScene({
      elements: [magicFrame],
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    API.setSelectedElements([magicFrame]);

    expect(
      actionSelectAllElementsInFrame.predicate!(h.elements, h.state, {}, h.app),
    ).toBe(true);
  });

  it("selects the non-deleted frame children, skipping bound text", () => {
    const { frame } = createFrameScene();
    API.setSelectedElements([frame]);

    API.executeAction(actionSelectAllElementsInFrame);

    expect(h.state.selectedElementIds).toEqual({
      rect: true,
      ellipse: true,
    });
  });

  it("selects nothing for an empty frame", () => {
    const frame = API.createElement({ type: "frame", id: "empty" });
    API.updateScene({
      elements: [frame],
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    API.setSelectedElements([frame]);

    const result = actionSelectAllElementsInFrame.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );

    expect(result).toMatchObject({
      appState: { selectedElementIds: {} },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  });

  it("is a no-op when the selection is not a frame", () => {
    const { rect } = createFrameScene();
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
  });
});

describe("actionRemoveAllElementsFromFrame", () => {
  it("shares the single-frame predicate", () => {
    const { frame, ellipse } = createFrameScene();

    API.setSelectedElements([frame]);
    expect(
      actionRemoveAllElementsFromFrame.predicate!(
        h.elements,
        h.state,
        {},
        h.app,
      ),
    ).toBe(true);

    API.setSelectedElements([ellipse]);
    expect(
      actionRemoveAllElementsFromFrame.predicate!(
        h.elements,
        h.state,
        {},
        h.app,
      ),
    ).toBe(false);
  });

  it("detaches every child from the frame and keeps the frame selected", () => {
    const { frame } = createFrameScene();
    API.setSelectedElements([frame]);

    API.executeAction(actionRemoveAllElementsFromFrame);

    const byId = new Map(h.elements.map((el) => [el.id, el]));
    expect(byId.get("rect")!.frameId).toBe(null);
    expect(byId.get("boundText")!.frameId).toBe(null);
    expect(byId.get("ellipse")!.frameId).toBe(null);
    expect(byId.get("frame")!.isDeleted).toBe(false);
    expect(h.state.selectedElementIds).toEqual({ frame: true });
  });

  it("records a single undoable entry", () => {
    const { frame } = createFrameScene();
    API.setSelectedElements([frame]);

    const undoBefore = API.getUndoStack().length;
    API.executeAction(actionRemoveAllElementsFromFrame);
    expect(API.getUndoStack().length).toBe(undoBefore + 1);

    Keyboard.undo();
    const ellipse = h.elements.find((el) => el.id === "ellipse")!;
    expect(ellipse.frameId).toBe("frame");
  });

  it("is a no-op when the selection is not a frame", () => {
    const { ellipse } = createFrameScene();
    API.setSelectedElements([ellipse]);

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
  });
});

describe("actionupdateFrameRendering", () => {
  it("toggles frame rendering and reports it via checked", () => {
    const initial = h.state.frameRendering.enabled;
    expect(actionupdateFrameRendering.checked!(h.state)).toBe(initial);

    API.executeAction(actionupdateFrameRendering);
    expect(h.state.frameRendering.enabled).toBe(!initial);
    expect(actionupdateFrameRendering.checked!(h.state)).toBe(!initial);

    API.executeAction(actionupdateFrameRendering);
    expect(h.state.frameRendering.enabled).toBe(initial);
  });

  it("preserves the other frameRendering flags", () => {
    API.setAppState({
      frameRendering: {
        enabled: true,
        name: false,
        outline: true,
        clip: false,
      },
    });

    API.executeAction(actionupdateFrameRendering);

    expect(h.state.frameRendering).toEqual({
      enabled: false,
      name: false,
      outline: true,
      clip: false,
    });
  });
});

describe("actionWrapSelectionInFrame", () => {
  it("is disabled with an empty selection or when a frame is selected", () => {
    const { frame, outside } = createFrameScene();

    API.setSelectedElements([]);
    expect(
      actionWrapSelectionInFrame.predicate!(h.elements, h.state, {}, h.app),
    ).toBe(false);

    API.setSelectedElements([outside, frame]);
    expect(
      actionWrapSelectionInFrame.predicate!(h.elements, h.state, {}, h.app),
    ).toBe(false);

    API.setSelectedElements([outside]);
    expect(
      actionWrapSelectionInFrame.predicate!(h.elements, h.state, {}, h.app),
    ).toBe(true);
  });

  it("wraps the selection in a padded frame and selects it", () => {
    const rect1 = API.createElement({
      id: "r1",
      x: 10,
      y: 20,
      width: 100,
      height: 50,
    });
    const rect2 = API.createElement({
      id: "r2",
      x: 200,
      y: 100,
      width: 50,
      height: 80,
    });
    const other = API.createElement({ id: "other", x: 500, y: 500 });
    API.updateScene({
      elements: [rect1, rect2, other],
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    API.setSelectedElements([rect1, rect2]);

    API.executeAction(actionWrapSelectionInFrame);

    const frames = h.elements.filter((el) => el.type === "frame");
    expect(frames).toHaveLength(1);
    const [frame] = frames;
    expect(frame).toMatchObject({
      x: 10 - 16,
      y: 20 - 16,
      width: 250 - 10 + 32,
      height: 180 - 20 + 32,
    });
    expect(h.state.selectedElementIds).toEqual({ [frame.id]: true });

    const byId = new Map(h.elements.map((el) => [el.id, el]));
    expect(byId.get("r1")!.frameId).toBe(frame.id);
    expect(byId.get("r2")!.frameId).toBe(frame.id);
    expect(byId.get("other")!.frameId).toBe(null);
  });

  it("removes partially selected group members from the edited group", () => {
    const a = API.createElement({ id: "a", groupIds: ["g1"] });
    const b = API.createElement({ id: "b", x: 200, groupIds: ["g1"] });
    API.updateScene({
      elements: [a, b],
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    API.setSelectedElements([a], "g1");
    expect(h.state.editingGroupId).toBe("g1");

    API.executeAction(actionWrapSelectionInFrame);

    const byId = new Map(h.elements.map((el) => [el.id, el]));
    expect(byId.get("a")!.groupIds).toEqual([]);
    expect(byId.get("b")!.groupIds).toEqual(["g1"]);
    expect(byId.get("a")!.frameId).not.toBe(null);
    expect(byId.get("b")!.frameId).toBe(null);
  });

  it("can be undone in one step", () => {
    const rect = API.createElement({ id: "r1" });
    API.updateScene({
      elements: [rect],
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    API.setSelectedElements([rect]);

    API.executeAction(actionWrapSelectionInFrame);
    expect(
      h.elements.filter((el) => el.type === "frame" && !el.isDeleted),
    ).toHaveLength(1);

    Keyboard.undo();

    expect(
      h.elements.filter((el) => el.type === "frame" && !el.isDeleted),
    ).toHaveLength(0);
    expect(h.elements.find((el) => el.id === "r1")!.frameId).toBe(null);
  });
});
