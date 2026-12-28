import {
  CODES,
  FONT_FAMILY,
  KEYS,
  ROUNDNESS,
  getLineHeight,
} from "@excalidraw/common";
import { CaptureUpdateAction } from "@excalidraw/element";

import type {
  ExcalidrawTextElement,
  NonDeletedExcalidrawElement,
} from "@excalidraw/element/types";

import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { Keyboard } from "../tests/helpers/ui";
import { render } from "../tests/test-utils";

import {
  actionCopyStyles,
  actionPasteStyles,
  copiedStyles,
} from "./actionStyles";

const { h } = window;

const getById = (id: string) =>
  h.elements.find((el) => el.id === id)! as NonDeletedExcalidrawElement;

const copyFrom = (id: string) => {
  API.setSelectedElements([getById(id)]);
  API.executeAction(actionCopyStyles);
};

const pasteTo = (...ids: string[]) => {
  API.setSelectedElements(ids.map(getById));
  API.executeAction(actionPasteStyles);
};

const keyEvent = (init: KeyboardEventInit) =>
  new KeyboardEvent("keydown", init) as unknown as React.KeyboardEvent;

describe("actionStyles", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  // must run first: `copiedStyles` is module state shared by every test
  it("pasteStyles leaves elements untouched when nothing was copied", () => {
    const rect = API.createElement({ id: "rect", strokeColor: "#000000" });
    API.setElements([rect]);
    API.setSelectedElements([rect]);

    const result = actionPasteStyles.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );

    expect(copiedStyles).toBe("{}");
    expect(result).toEqual({
      elements: h.elements,
      captureUpdate: CaptureUpdateAction.EVENTUALLY,
    });
  });

  it("copyStyles keeps the previous clipboard when nothing is selected", () => {
    const rect = API.createElement({ id: "rect" });
    API.setElements([rect]);
    copyFrom("rect");
    const before = copiedStyles;

    API.setSelectedElements([]);
    API.executeAction(actionCopyStyles);

    expect(copiedStyles).toBe(before);
  });

  it("copyStyles stores the container and its bound text and shows a toast", () => {
    const container = API.createElement({
      id: "container",
      boundElements: [{ id: "label", type: "text" }],
    });
    const label = API.createElement({
      type: "text",
      id: "label",
      text: "label",
      containerId: "container",
    });
    API.setElements([container, label]);

    copyFrom("container");

    expect(JSON.parse(copiedStyles).map((el: { id: string }) => el.id)).toEqual(
      ["container", "label"],
    );
    expect(h.state.toast?.message).toBe("Copied styles.");
  });

  it("pastes generic styles in a single undoable step", () => {
    const source = API.createElement({
      id: "source",
      strokeColor: "#e03131",
      backgroundColor: "#a5d8ff",
      fillStyle: "cross-hatch",
      strokeWidth: 4,
      strokeStyle: "dashed",
      roughness: 2,
      opacity: 40,
    });
    const target = API.createElement({ id: "target", x: 200 });
    API.updateScene({
      elements: [source, target],
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    copyFrom("source");
    const undoStackSize = h.history.undoStack.length;

    pasteTo("target");

    expect(getById("target")).toMatchObject({
      strokeColor: "#e03131",
      backgroundColor: "#a5d8ff",
      fillStyle: "cross-hatch",
      strokeWidth: 4,
      strokeStyle: "dashed",
      roughness: 2,
      opacity: 40,
      x: 200,
    });
    expect(h.history.undoStack.length).toBe(undoStackSize + 1);

    Keyboard.undo();
    expect(getById("target").strokeColor).toBe(target.strokeColor);
    expect(getById("target").fillStyle).toBe(target.fillStyle);
  });

  it("applies the source roundness when compatible, otherwise the target default", () => {
    const roundRect = API.createElement({
      id: "roundRect",
      roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
    });
    const sharpRect = API.createElement({ id: "sharpRect", roundness: null });
    const otherRect = API.createElement({
      id: "otherRect",
      roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
    });
    const diamond = API.createElement({
      type: "diamond",
      id: "diamond",
      roundness: null,
    });
    API.setElements([roundRect, sharpRect, otherRect, diamond]);

    copyFrom("roundRect");
    pasteTo("sharpRect", "diamond");
    expect(getById("sharpRect").roundness).toEqual({
      type: ROUNDNESS.ADAPTIVE_RADIUS,
    });
    expect(getById("diamond").roundness).toEqual({
      type: ROUNDNESS.PROPORTIONAL_RADIUS,
    });

    copyFrom("diamond");
    pasteTo("otherRect");
    expect(getById("otherRect").roundness).toEqual({
      type: ROUNDNESS.ADAPTIVE_RADIUS,
    });

    API.setElements([
      ...h.elements,
      API.createElement({ id: "plain", roundness: null }),
    ]);
    copyFrom("plain");
    pasteTo("otherRect");
    expect(getById("otherRect").roundness).toBe(null);
  });

  it("copies font properties between text elements", () => {
    const source = API.createElement({
      type: "text",
      id: "source",
      text: "source",
      fontSize: 36,
      fontFamily: FONT_FAMILY.Nunito,
      textAlign: "right",
    });
    const target = API.createElement({
      type: "text",
      id: "target",
      text: "target",
      fontSize: 12,
      fontFamily: FONT_FAMILY.Virgil,
      textAlign: "left",
    });
    API.setElements([source, target]);

    copyFrom("source");
    pasteTo("target");

    const pasted = getById("target") as ExcalidrawTextElement;
    expect(pasted.fontSize).toBe(36);
    expect(pasted.fontFamily).toBe(FONT_FAMILY.Nunito);
    expect(pasted.textAlign).toBe("right");
    expect(pasted.lineHeight).toBe(source.lineHeight);
    expect(pasted.text).toBe("target");
  });

  it("falls back to default text props when pasting a shape style onto text", () => {
    const rect = API.createElement({ id: "rect", strokeColor: "#2f9e44" });
    const text = API.createElement({
      type: "text",
      id: "text",
      text: "hello",
      fontSize: 12,
      fontFamily: FONT_FAMILY.Nunito,
      textAlign: "right",
    });
    API.setElements([rect, text]);

    copyFrom("rect");
    pasteTo("text");

    const pasted = getById("text") as ExcalidrawTextElement;
    expect(pasted.strokeColor).toBe("#2f9e44");
    expect(pasted.fontSize).toBe(20);
    expect(pasted.fontFamily).toBe(FONT_FAMILY.Excalifont);
    expect(pasted.textAlign).toBe("left");
    expect(pasted.lineHeight).toBe(getLineHeight(FONT_FAMILY.Excalifont));
  });

  it("pastes bound-text styles onto the target container's label", () => {
    const sourceContainer = API.createElement({
      id: "sourceContainer",
      strokeColor: "#1971c2",
      boundElements: [{ id: "sourceLabel", type: "text" }],
    });
    const sourceLabel = API.createElement({
      type: "text",
      id: "sourceLabel",
      text: "a",
      strokeColor: "#f08c00",
      fontSize: 28,
      containerId: "sourceContainer",
    });
    const targetContainer = API.createElement({
      id: "targetContainer",
      x: 300,
      boundElements: [{ id: "targetLabel", type: "text" }],
    });
    const targetLabel = API.createElement({
      type: "text",
      id: "targetLabel",
      text: "b",
      fontSize: 16,
      containerId: "targetContainer",
    });
    API.setElements([
      sourceContainer,
      sourceLabel,
      targetContainer,
      targetLabel,
    ]);

    copyFrom("sourceContainer");
    pasteTo("targetContainer");

    expect(getById("targetContainer").strokeColor).toBe("#1971c2");
    const label = getById("targetLabel") as ExcalidrawTextElement;
    expect(label.strokeColor).toBe("#f08c00");
    expect(label.fontSize).toBe(28);
  });

  it("leaves a bound label untouched when the copied element had no label", () => {
    const rect = API.createElement({ id: "rect", strokeColor: "#1971c2" });
    const container = API.createElement({
      id: "container",
      x: 300,
      boundElements: [{ id: "label", type: "text" }],
    });
    const label = API.createElement({
      type: "text",
      id: "label",
      text: "b",
      fontSize: 16,
      strokeColor: "#000000",
      containerId: "container",
    });
    API.setElements([rect, container, label]);

    copyFrom("rect");
    pasteTo("container");

    expect(getById("container").strokeColor).toBe("#1971c2");
    expect(getById("label")).toBe(label);
  });

  it("copies arrowheads only between arrows", () => {
    const source = API.createElement({
      type: "arrow",
      id: "source",
      startArrowhead: "circle",
      endArrowhead: "triangle",
    });
    const target = API.createElement({
      type: "arrow",
      id: "target",
      startArrowhead: null,
      endArrowhead: "arrow",
    });
    API.setElements([source, target]);

    copyFrom("source");
    pasteTo("target");

    expect(getById("target")).toMatchObject({
      startArrowhead: "circle",
      endArrowhead: "triangle",
    });
  });

  it("keeps frames transparent and sharp", () => {
    const rect = API.createElement({
      id: "rect",
      backgroundColor: "#ffc9c9",
      strokeColor: "#e03131",
      roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
    });
    const frame = API.createElement({ type: "frame", id: "frame", x: 300 });
    API.setElements([rect, frame]);

    copyFrom("rect");
    pasteTo("frame");

    expect(getById("frame")).toMatchObject({
      strokeColor: "#e03131",
      backgroundColor: "transparent",
      roundness: null,
    });
  });

  it("maps Ctrl+Alt+C / Ctrl+Alt+V via event.code", () => {
    expect(
      actionCopyStyles.keyTest!(
        keyEvent({ ctrlKey: true, altKey: true, code: CODES.C }),
      ),
    ).toBe(true);
    expect(
      actionPasteStyles.keyTest!(
        keyEvent({ ctrlKey: true, altKey: true, code: CODES.V }),
      ),
    ).toBe(true);
    expect(
      actionCopyStyles.keyTest!(
        keyEvent({ ctrlKey: true, code: CODES.C, key: KEYS.C }),
      ),
    ).toBe(false);
    expect(
      actionPasteStyles.keyTest!(keyEvent({ altKey: true, code: CODES.V })),
    ).toBe(false);
  });
});
