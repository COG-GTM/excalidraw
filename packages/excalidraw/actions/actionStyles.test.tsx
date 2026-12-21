import { vi } from "vitest";

import {
  CODES,
  DEFAULT_FONT_FAMILY,
  DEFAULT_FONT_SIZE,
  FONT_FAMILY,
  ROUNDNESS,
} from "@excalidraw/common";
import { CaptureUpdateAction } from "@excalidraw/element";

import type {
  ExcalidrawRectangleElement,
  FontFamilyValues,
  NonDeletedExcalidrawElement,
  TextAlign,
} from "@excalidraw/element/types";

import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { Keyboard } from "../tests/helpers/ui";
import { act, render } from "../tests/test-utils";

import { actionCopyStyles, actionPasteStyles } from "./actionStyles";

const { h } = window;

const getElement = (id: string) =>
  h.elements.find((el) => el.id === id)! as NonDeletedExcalidrawElement;

const copyStylesFrom = (id: string) => {
  API.setSelectedElements([getElement(id)]);
  API.executeAction(actionCopyStyles);
};

const pasteStylesTo = (...ids: string[]) => {
  API.setSelectedElements(ids.map(getElement));
  API.executeAction(actionPasteStyles);
};

const createContainerWithText = (
  id: string,
  containerProps: Partial<ExcalidrawRectangleElement> = {},
  textProps: {
    fontSize?: number;
    fontFamily?: FontFamilyValues;
    textAlign?: TextAlign;
  } = {},
) => {
  const container = API.createElement({
    type: "rectangle",
    id,
    width: 200,
    height: 100,
    boundElements: [{ type: "text", id: `${id}-text` }],
    ...containerProps,
  });
  const text = API.createElement({
    type: "text",
    id: `${id}-text`,
    text: id,
    containerId: id,
    ...textProps,
  });
  return [container, text] as const;
};

describe("actionStyles", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  it("paste is a no-op when no styles were copied", async () => {
    vi.resetModules();
    const { actionPasteStyles: freshPasteStyles } = await import(
      "./actionStyles"
    );
    const rect = API.createElement({ type: "rectangle", id: "rect" });
    API.setElements([rect]);
    API.setSelectedElements([rect]);

    const result = freshPasteStyles.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );

    expect(result).toEqual({
      elements: h.elements,
      captureUpdate: CaptureUpdateAction.EVENTUALLY,
    });
  });

  it("copy without a selection shows a toast but doesn't change copied styles", () => {
    const source = API.createElement({
      type: "rectangle",
      id: "source",
      strokeColor: "#e03131",
    });
    const target = API.createElement({ type: "rectangle", id: "target" });
    API.setElements([source, target]);
    copyStylesFrom("source");

    API.setSelectedElements([]);
    API.executeAction(actionCopyStyles);
    expect(h.state.toast?.message).toBe("Copied styles.");

    pasteStylesTo("target");
    expect(getElement("target").strokeColor).toBe("#e03131");
  });

  it("maps keyboard shortcuts", () => {
    const event = (code: string, alt: boolean) =>
      new KeyboardEvent("keydown", { code, ctrlKey: true, altKey: alt });

    expect(actionCopyStyles.keyTest!(event(CODES.C, true))).toBe(true);
    expect(actionCopyStyles.keyTest!(event(CODES.C, false))).toBe(false);
    expect(actionCopyStyles.keyTest!(event(CODES.V, true))).toBe(false);
    expect(actionPasteStyles.keyTest!(event(CODES.V, true))).toBe(true);
    expect(actionPasteStyles.keyTest!(event(CODES.V, false))).toBe(false);
  });

  it("copies container + bound text styles and pastes them onto another container", () => {
    const [sourceContainer, sourceText] = createContainerWithText(
      "source",
      { strokeColor: "#1971c2" },
      { fontSize: 36, fontFamily: FONT_FAMILY.Nunito, textAlign: "right" },
    );
    const [targetContainer, targetText] = createContainerWithText("target");
    API.setElements([sourceContainer, sourceText, targetContainer, targetText]);

    copyStylesFrom(sourceContainer.id);
    pasteStylesTo(targetContainer.id);

    expect(getElement(targetContainer.id).strokeColor).toBe("#1971c2");
    const pastedText = getElement(targetText.id) as typeof targetText;
    expect(pastedText.fontSize).toBe(36);
    expect(pastedText.fontFamily).toBe(FONT_FAMILY.Nunito);
    expect(targetText.textAlign).toBe("left");
    expect(pastedText.textAlign).toBe("right");
    expect(pastedText.containerId).toBe(targetContainer.id);
  });

  it("leaves bound text untouched when the copied element had no text", () => {
    const source = API.createElement({
      type: "rectangle",
      id: "source",
      strokeColor: "#2f9e44",
    });
    const [container, text] = createContainerWithText(
      "container",
      {},
      { fontSize: 28 },
    );
    API.setElements([source, container, text]);
    const textBefore = { ...text };

    copyStylesFrom("source");
    pasteStylesTo(container.id);

    expect(getElement(container.id).strokeColor).toBe("#2f9e44");
    expect(getElement(text.id)).toEqual(textBefore);
  });

  it("resets text properties to defaults when pasting non-text styles onto text", () => {
    const source = API.createElement({
      type: "rectangle",
      id: "source",
      strokeColor: "#f08c00",
    });
    const text = API.createElement({
      type: "text",
      id: "text",
      text: "hi",
      fontSize: 48,
      fontFamily: FONT_FAMILY.Nunito,
      textAlign: "right",
    });
    API.setElements([source, text]);

    copyStylesFrom("source");
    pasteStylesTo("text");

    const pasted = getElement("text") as typeof text;
    expect(pasted.strokeColor).toBe("#f08c00");
    expect(pasted.fontSize).toBe(DEFAULT_FONT_SIZE);
    expect(pasted.fontFamily).toBe(DEFAULT_FONT_FAMILY);
  });

  it("converts roundness to the target's default type when incompatible", () => {
    const source = API.createElement({
      type: "rectangle",
      id: "source",
      roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
    });
    const sharpSource = API.createElement({
      type: "rectangle",
      id: "sharpSource",
      roundness: null,
    });
    const rect = API.createElement({
      type: "rectangle",
      id: "rect",
      roundness: null,
    });
    const diamond = API.createElement({
      type: "diamond",
      id: "diamond",
      roundness: null,
    });
    API.setElements([source, sharpSource, rect, diamond]);

    copyStylesFrom("source");
    pasteStylesTo("rect", "diamond");

    expect(getElement("rect").roundness).toEqual({
      type: ROUNDNESS.ADAPTIVE_RADIUS,
    });
    expect(getElement("diamond").roundness).toEqual({
      type: ROUNDNESS.PROPORTIONAL_RADIUS,
    });

    copyStylesFrom("sharpSource");
    pasteStylesTo("rect", "diamond");

    expect(getElement("rect").roundness).toBe(null);
    expect(getElement("diamond").roundness).toBe(null);
  });

  it("copies arrowheads only between arrows", () => {
    const sourceArrow = API.createElement({
      type: "arrow",
      id: "sourceArrow",
      startArrowhead: "circle",
      endArrowhead: "triangle",
      strokeColor: "#9c36b5",
    });
    const targetArrow = API.createElement({
      type: "arrow",
      id: "targetArrow",
      startArrowhead: null,
      endArrowhead: "arrow",
    });
    const line = API.createElement({ type: "line", id: "line" });
    API.setElements([sourceArrow, targetArrow, line]);

    copyStylesFrom("sourceArrow");
    pasteStylesTo("targetArrow", "line");

    const arrow = getElement("targetArrow") as typeof targetArrow;
    expect(arrow.startArrowhead).toBe("circle");
    expect(arrow.endArrowhead).toBe("triangle");
    expect(getElement("line").strokeColor).toBe("#9c36b5");
    expect("startArrowhead" in getElement("line")).toBe(true);
    expect((getElement("line") as typeof line).startArrowhead).toBe(null);
  });

  it("keeps frames transparent and sharp", () => {
    const source = API.createElement({
      type: "rectangle",
      id: "source",
      backgroundColor: "#ffc9c9",
      strokeColor: "#e03131",
      roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
    });
    const frame = API.createElement({ type: "frame", id: "frame" });
    API.setElements([source, frame]);

    copyStylesFrom("source");
    pasteStylesTo("frame");

    expect(getElement("frame").strokeColor).toBe("#e03131");
    expect(getElement("frame").backgroundColor).toBe("transparent");
    expect(getElement("frame").roundness).toBe(null);
  });

  it("paste via keyboard records one undo entry", () => {
    const source = API.createElement({
      type: "rectangle",
      id: "source",
      strokeColor: "#e03131",
    });
    const target = API.createElement({ type: "rectangle", id: "target" });
    act(() => {
      h.app.updateScene({
        elements: [source, target],
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    });
    copyStylesFrom("source");
    API.setSelectedElements([getElement("target")]);
    const undoStackSize = API.getUndoStack().length;

    Keyboard.withModifierKeys({ ctrl: true, alt: true }, () => {
      Keyboard.codeDown(CODES.V);
    });

    expect(getElement("target").strokeColor).toBe("#e03131");
    expect(API.getUndoStack().length).toBe(undoStackSize + 1);

    Keyboard.undo();
    expect(getElement("target").strokeColor).toBe(target.strokeColor);
  });
});
