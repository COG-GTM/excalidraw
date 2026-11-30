import React from "react";
import { vi } from "vitest";

import {
  CODES,
  DEFAULT_FONT_FAMILY,
  DEFAULT_FONT_SIZE,
  DEFAULT_TEXT_ALIGN,
  FONT_FAMILY,
  ROUNDNESS,
  getLineHeight,
} from "@excalidraw/common";
import { CaptureUpdateAction } from "@excalidraw/element";

import type {
  ExcalidrawArrowElement,
  ExcalidrawTextElement,
  NonDeletedExcalidrawElement,
} from "@excalidraw/element/types";

import { t } from "../i18n";
import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { render } from "../tests/test-utils";

import {
  actionCopyStyles,
  actionPasteStyles,
  copiedStyles,
} from "./actionStyles";

const { h } = window;

const getSceneElement = <T extends { id: string }>(element: T): T => {
  const sceneElement = h.app.scene
    .getElementsMapIncludingDeleted()
    .get(element.id);
  expect(sceneElement).toBeDefined();
  return sceneElement as unknown as T;
};

const copyStylesFrom = (element: NonDeletedExcalidrawElement) => {
  API.setSelectedElements([element]);
  API.executeAction(actionCopyStyles);
};

const pasteStylesTo = (...elements: NonDeletedExcalidrawElement[]) => {
  API.setSelectedElements(elements);
  API.executeAction(actionPasteStyles);
};

describe("actionStyles (copy/paste styles)", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  it("maps keyboard shortcuts to Ctrl+Alt+C / Ctrl+Alt+V", () => {
    const event = (code: string, alt = true) =>
      new KeyboardEvent("keydown", { code, ctrlKey: true, altKey: alt });

    expect(actionCopyStyles.keyTest!(event(CODES.C))).toBe(true);
    expect(actionCopyStyles.keyTest!(event(CODES.C, false))).toBe(false);
    expect(actionCopyStyles.keyTest!(event(CODES.V))).toBe(false);
    expect(actionPasteStyles.keyTest!(event(CODES.V))).toBe(true);
    expect(actionPasteStyles.keyTest!(event(CODES.V, false))).toBe(false);
    expect(actionPasteStyles.keyTest!(event(CODES.C))).toBe(false);
  });

  it("paste is a no-op before any styles were copied", async () => {
    vi.resetModules();
    const fresh = await import("./actionStyles");
    expect(fresh.copiedStyles).toBe("{}");

    const rect = API.createElement({ type: "rectangle" });
    API.setElements([rect]);
    API.setSelectedElements([rect]);

    // copying with nothing selected keeps the clipboard empty
    const copyResult = fresh.actionCopyStyles.perform(
      h.app.scene.getElementsIncludingDeleted(),
      { ...h.state, selectedElementIds: {} },
      null,
      h.app,
    );
    expect(fresh.copiedStyles).toBe("{}");
    expect(copyResult).toMatchObject({
      appState: { toast: { message: t("toast.copyStyles") } },
      captureUpdate: CaptureUpdateAction.EVENTUALLY,
    });

    const pasteResult = fresh.actionPasteStyles.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );
    expect(pasteResult).toEqual({
      elements: h.elements,
      captureUpdate: CaptureUpdateAction.EVENTUALLY,
    });
  });

  it("copies container and bound text styles together", () => {
    const { container, text } = createContainerWithText({
      strokeColor: "#e03131",
      fontSize: 36,
    });
    copyStylesFrom(container);

    const copied = JSON.parse(copiedStyles);
    expect(copied).toHaveLength(2);
    expect(copied[0].id).toBe(container.id);
    expect(copied[1].id).toBe(text.id);
    expect(copied[1].fontSize).toBe(36);
    expect(h.state.toast?.message).toBe(t("toast.copyStyles"));
  });

  it("pastes container styles to the container and text styles to its bound text", () => {
    const source = createContainerWithText({
      id: "source",
      strokeColor: "#e03131",
      backgroundColor: "#a5d8ff",
      fontSize: 36,
      fontFamily: FONT_FAMILY.Nunito,
      textAlign: "right",
    });
    const target = createContainerWithText({ id: "target", x: 400 });
    API.setElements([
      source.container,
      source.text,
      target.container,
      target.text,
    ]);

    copyStylesFrom(source.container);
    pasteStylesTo(target.container);

    const container = getSceneElement(target.container);
    const text = getSceneElement(target.text) as ExcalidrawTextElement;
    expect(container.strokeColor).toBe("#e03131");
    expect(container.backgroundColor).toBe("#a5d8ff");
    expect(text.strokeColor).toBe("#e03131");
    expect(text.fontSize).toBe(36);
    expect(text.fontFamily).toBe(FONT_FAMILY.Nunito);
    expect(text.textAlign).toBe("right");
  });

  it("leaves bound text untouched when the copied element had no bound text", () => {
    const source = API.createElement({
      type: "rectangle",
      strokeColor: "#e03131",
    });
    const target = createContainerWithText({ id: "target", x: 400 });
    API.setElements([source, target.container, target.text]);

    copyStylesFrom(source);
    pasteStylesTo(target.container);

    expect(getSceneElement(target.container).strokeColor).toBe("#e03131");
    const text = getSceneElement(target.text) as ExcalidrawTextElement;
    expect(text.strokeColor).toBe(target.text.strokeColor);
    expect(text.fontSize).toBe(target.text.fontSize);
    expect(text.version).toBe(target.text.version);
  });

  it("copies font properties between standalone text elements", () => {
    const source = API.createElement({
      type: "text",
      text: "source",
      fontSize: 48,
      fontFamily: FONT_FAMILY.Nunito,
      textAlign: "center",
      strokeColor: "#2f9e44",
    });
    const target = API.createElement({ type: "text", text: "target", x: 300 });
    API.setElements([source, target]);

    copyStylesFrom(source);
    pasteStylesTo(target);

    const text = getSceneElement(target) as ExcalidrawTextElement;
    expect(text.fontSize).toBe(48);
    expect(text.fontFamily).toBe(FONT_FAMILY.Nunito);
    expect(text.textAlign).toBe("center");
    expect(text.lineHeight).toBe(source.lineHeight);
    expect(text.strokeColor).toBe("#2f9e44");
  });

  it("falls back to default font properties when pasting non-text styles onto text", () => {
    const source = API.createElement({
      type: "rectangle",
      strokeColor: "#1971c2",
    });
    const target = API.createElement({
      type: "text",
      text: "target",
      x: 300,
      fontSize: 64,
      fontFamily: FONT_FAMILY.Nunito,
      textAlign: "right",
    });
    API.setElements([source, target]);

    copyStylesFrom(source);
    pasteStylesTo(target);

    const text = getSceneElement(target) as ExcalidrawTextElement;
    expect(text.strokeColor).toBe("#1971c2");
    expect(text.fontSize).toBe(DEFAULT_FONT_SIZE);
    expect(text.fontFamily).toBe(DEFAULT_FONT_FAMILY);
    expect(text.textAlign).toBe(DEFAULT_TEXT_ALIGN);
    expect(text.lineHeight).toBe(getLineHeight(DEFAULT_FONT_FAMILY));
  });

  it("copies arrowheads only between arrows", () => {
    const sourceArrow = API.createElement({
      type: "arrow",
      startArrowhead: "circle",
      endArrowhead: "triangle",
      strokeColor: "#f08c00",
    });
    const targetArrow = API.createElement({
      type: "arrow",
      x: 300,
      startArrowhead: null,
      endArrowhead: "arrow",
    });
    const targetRect = API.createElement({ type: "rectangle", x: 600 });
    API.setElements([sourceArrow, targetArrow, targetRect]);

    copyStylesFrom(sourceArrow);
    pasteStylesTo(targetArrow, targetRect);

    const arrow = getSceneElement(targetArrow) as ExcalidrawArrowElement;
    expect(arrow.startArrowhead).toBe("circle");
    expect(arrow.endArrowhead).toBe("triangle");
    expect(arrow.strokeColor).toBe("#f08c00");
    const rect = getSceneElement(targetRect);
    expect(rect.strokeColor).toBe("#f08c00");
    expect("startArrowhead" in rect).toBe(false);
  });

  it("maps roundness to a type supported by the target element", () => {
    const roundRect = API.createElement({
      type: "rectangle",
      roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
    });
    const sharpRect = API.createElement({
      type: "rectangle",
      x: 200,
      roundness: null,
    });
    const diamond = API.createElement({
      type: "diamond",
      x: 400,
      roundness: null,
    });
    API.setElements([roundRect, sharpRect, diamond]);

    copyStylesFrom(roundRect);
    pasteStylesTo(sharpRect, diamond);

    expect(getSceneElement(sharpRect).roundness).toEqual({
      type: ROUNDNESS.ADAPTIVE_RADIUS,
    });
    // diamonds can't use adaptive radius -> fall back to their default
    expect(getSceneElement(diamond).roundness).toEqual({
      type: ROUNDNESS.PROPORTIONAL_RADIUS,
    });

    // pasting from a sharp element removes roundness
    const sharpSource = API.createElement({
      type: "rectangle",
      x: 800,
      roundness: null,
    });
    API.setElements([...h.elements, sharpSource]);
    copyStylesFrom(sharpSource);
    pasteStylesTo(getSceneElement(diamond));
    expect(getSceneElement(diamond).roundness).toBe(null);
  });

  it("keeps frames transparent and sharp", () => {
    const source = API.createElement({
      type: "rectangle",
      backgroundColor: "#ffc9c9",
      strokeColor: "#e03131",
      roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
    });
    const frame = API.createElement({
      type: "frame",
      x: 300,
      width: 200,
      height: 200,
    });
    API.setElements([source, frame]);

    copyStylesFrom(source);
    pasteStylesTo(frame);

    const pastedFrame = getSceneElement(frame);
    expect(pastedFrame.strokeColor).toBe("#e03131");
    expect(pastedFrame.backgroundColor).toBe("transparent");
    expect(pastedFrame.roundness).toBe(null);
  });

  it("records paste as an undoable change", () => {
    const source = API.createElement({
      type: "rectangle",
      strokeColor: "#e03131",
    });
    const target = API.createElement({ type: "rectangle", x: 300 });
    API.updateScene({
      elements: [source, target],
      captureUpdate: CaptureUpdateAction.NEVER,
    });

    copyStylesFrom(source);
    const undoStackSize = API.getUndoStack().length;
    pasteStylesTo(target);

    expect(API.getUndoStack().length).toBe(undoStackSize + 1);
    expect(getSceneElement(target).strokeColor).toBe("#e03131");
  });
});

function createContainerWithText(opts: {
  id?: string;
  x?: number;
  strokeColor?: string;
  backgroundColor?: string;
  fontSize?: number;
  fontFamily?: ExcalidrawTextElement["fontFamily"];
  textAlign?: ExcalidrawTextElement["textAlign"];
}) {
  const id = opts.id ?? "container";
  const container = API.createElement({
    type: "rectangle",
    id,
    x: opts.x ?? 0,
    y: 0,
    width: 200,
    height: 100,
    strokeColor: opts.strokeColor,
    backgroundColor: opts.backgroundColor,
    boundElements: [{ type: "text", id: `${id}-text` }],
  });
  const text = API.createElement({
    type: "text",
    id: `${id}-text`,
    text: "label",
    containerId: id,
    strokeColor: opts.strokeColor,
    fontSize: opts.fontSize,
    fontFamily: opts.fontFamily,
    textAlign: opts.textAlign,
  });
  API.setElements([container, text]);
  return { container, text };
}
