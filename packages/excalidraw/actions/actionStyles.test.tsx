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

const styledRect = () =>
  API.createElement({
    type: "rectangle",
    id: "source",
    backgroundColor: "#ffc9c9",
    strokeColor: "#1971c2",
    strokeWidth: 4,
    strokeStyle: "dashed",
    fillStyle: "cross-hatch",
    opacity: 60,
    roughness: 2,
    roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
  });

describe("actionStyles", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  // must run first: copiedStyles is module state that starts as "{}"
  it("pasteStyles is a no-op before anything was copied", () => {
    const rect = API.createElement({ type: "rectangle" });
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

  it("keyTest maps Ctrl+Alt+C to copy and Ctrl+Alt+V to paste", () => {
    for (const [action, init, expected] of [
      [actionCopyStyles, { ctrlKey: true, altKey: true, code: CODES.C }, true],
      [actionPasteStyles, { ctrlKey: true, altKey: true, code: CODES.V }, true],
      [actionCopyStyles, { ctrlKey: true, altKey: true, code: CODES.V }, false],
      [
        actionPasteStyles,
        { ctrlKey: true, altKey: true, code: CODES.C },
        false,
      ],
      [
        actionCopyStyles,
        { ctrlKey: true, altKey: false, code: CODES.C },
        false,
      ],
      [
        actionPasteStyles,
        { ctrlKey: false, altKey: true, code: CODES.V },
        false,
      ],
    ] as const) {
      expect(action.keyTest!(init as KeyboardEvent)).toBe(expected);
    }
  });

  it("copyStyles with no selection shows a toast but keeps previous styles", () => {
    const source = styledRect();
    API.setElements([source]);
    API.setSelectedElements([source]);
    API.executeAction(actionCopyStyles);
    const before = copiedStyles;
    expect(before).toContain("#ffc9c9");

    API.setSelectedElements([]);
    API.executeAction(actionCopyStyles);

    expect(copiedStyles).toBe(before);
    expect(h.state.toast).toEqual({ message: "Copied styles." });
  });

  it("copies the selected element and its bound text", () => {
    const container = API.createElement({
      type: "rectangle",
      id: "container",
      boundElements: [{ type: "text", id: "label" }],
    });
    const label = API.createElement({
      type: "text",
      id: "label",
      text: "hello",
      containerId: "container",
    });
    API.setElements([container, label]);
    API.setSelectedElements([container]);

    API.executeAction(actionCopyStyles);

    expect(JSON.parse(copiedStyles).map((el: any) => el.id)).toEqual([
      "container",
      "label",
    ]);
  });

  it("pastes shape styles onto selected elements only", () => {
    const source = styledRect();
    const target = API.createElement({ type: "rectangle", id: "target" });
    const other = API.createElement({ type: "rectangle", id: "other" });
    API.setElements([source, target, other]);
    API.setSelectedElements([source]);
    API.executeAction(actionCopyStyles);

    API.setSelectedElements([
      h.app.scene.getNonDeletedElementsMap().get("target")!,
    ]);
    API.executeAction(actionPasteStyles);

    expect(h.app.scene.getNonDeletedElementsMap().get("target")!).toMatchObject(
      {
        backgroundColor: "#ffc9c9",
        strokeColor: "#1971c2",
        strokeWidth: 4,
        strokeStyle: "dashed",
        fillStyle: "cross-hatch",
        opacity: 60,
        roughness: 2,
        roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
      },
    );
    expect(h.app.scene.getNonDeletedElementsMap().get("other")!).toMatchObject({
      backgroundColor: other.backgroundColor,
      strokeWidth: other.strokeWidth,
    });
  });

  it("maps roundness to the target's default type or clears it", () => {
    const roundRect = styledRect();
    const ellipse = API.createElement({ type: "ellipse", id: "ellipse" });
    const line = API.createElement({ type: "line", id: "line" });
    API.setElements([roundRect, ellipse, line]);
    API.setSelectedElements([roundRect]);
    API.executeAction(actionCopyStyles);

    API.setSelectedElements([
      h.app.scene.getNonDeletedElementsMap().get("line")!,
    ]);
    API.executeAction(actionPasteStyles);
    expect(
      h.app.scene.getNonDeletedElementsMap().get("line")!.roundness,
    ).toEqual({
      type: ROUNDNESS.PROPORTIONAL_RADIUS,
    });

    const sharpRect = API.createElement({
      type: "rectangle",
      id: "sharp",
      roundness: null,
    });
    API.setElements([...h.elements, sharpRect]);
    API.setSelectedElements([
      h.app.scene.getNonDeletedElementsMap().get("sharp")!,
    ]);
    API.executeAction(actionCopyStyles);
    API.setSelectedElements([
      h.app.scene.getNonDeletedElementsMap().get("line")!,
    ]);
    API.executeAction(actionPasteStyles);
    expect(h.app.scene.getNonDeletedElementsMap().get("line")!.roundness).toBe(
      null,
    );
  });

  it("pastes text styles from a text element", () => {
    const sourceText = API.createElement({
      type: "text",
      id: "sourceText",
      text: "source",
      fontSize: 36,
      fontFamily: FONT_FAMILY.Nunito,
      textAlign: "center",
    });
    const targetText = API.createElement({
      type: "text",
      id: "targetText",
      text: "target",
    });
    API.setElements([sourceText, targetText]);
    API.setSelectedElements([sourceText]);
    API.executeAction(actionCopyStyles);

    API.setSelectedElements([
      h.app.scene.getNonDeletedElementsMap().get("targetText")!,
    ]);
    API.executeAction(actionPasteStyles);

    const next = h.app.scene
      .getNonDeletedElementsMap()
      .get("targetText")! as ExcalidrawTextElement;
    expect(next.fontSize).toBe(36);
    expect(next.fontFamily).toBe(FONT_FAMILY.Nunito);
    expect(next.textAlign).toBe("center");
    expect(next.lineHeight).toBe(sourceText.lineHeight);
  });

  it("falls back to default text styles when pasting from a shape", () => {
    const source = styledRect();
    const targetText = API.createElement({
      type: "text",
      id: "targetText",
      text: "target",
      fontSize: 40,
      fontFamily: FONT_FAMILY.Nunito,
      textAlign: "right",
    });
    API.setElements([source, targetText]);
    API.setSelectedElements([source]);
    API.executeAction(actionCopyStyles);

    API.setSelectedElements([
      h.app.scene.getNonDeletedElementsMap().get("targetText")!,
    ]);
    API.executeAction(actionPasteStyles);

    const next = h.app.scene
      .getNonDeletedElementsMap()
      .get("targetText")! as ExcalidrawTextElement;
    expect(next.fontSize).toBe(DEFAULT_FONT_SIZE);
    expect(next.fontFamily).toBe(DEFAULT_FONT_FAMILY);
    expect(next.textAlign).toBe(DEFAULT_TEXT_ALIGN);
    expect(next.lineHeight).toBe(getLineHeight(DEFAULT_FONT_FAMILY));
    expect(next.strokeColor).toBe("#1971c2");
  });

  it("pastes the copied bound text styles onto a target's bound text", () => {
    const container = API.createElement({
      type: "rectangle",
      id: "container",
      backgroundColor: "#b2f2bb",
      boundElements: [{ type: "text", id: "label" }],
    });
    const label = API.createElement({
      type: "text",
      id: "label",
      text: "src",
      fontSize: 28,
      strokeColor: "#e03131",
      containerId: "container",
    });
    const target = API.createElement({
      type: "rectangle",
      id: "target",
      boundElements: [{ type: "text", id: "targetLabel" }],
    });
    const targetLabel = API.createElement({
      type: "text",
      id: "targetLabel",
      text: "dst",
      containerId: "target",
    });
    API.setElements([container, label, target, targetLabel]);
    API.setSelectedElements([container]);
    API.executeAction(actionCopyStyles);

    API.setSelectedElements([
      h.app.scene.getNonDeletedElementsMap().get("target")!,
    ]);
    API.executeAction(actionPasteStyles);

    expect(
      h.app.scene.getNonDeletedElementsMap().get("target")!.backgroundColor,
    ).toBe("#b2f2bb");
    const nextLabel = h.app.scene
      .getNonDeletedElementsMap()
      .get("targetLabel")! as ExcalidrawTextElement;
    expect(nextLabel.fontSize).toBe(28);
    expect(nextLabel.strokeColor).toBe("#e03131");
  });

  it("leaves a target's bound text untouched when no bound text was copied", () => {
    const source = styledRect();
    const target = API.createElement({
      type: "rectangle",
      id: "target",
      boundElements: [{ type: "text", id: "targetLabel" }],
    });
    const targetLabel = API.createElement({
      type: "text",
      id: "targetLabel",
      text: "dst",
      fontSize: 16,
      containerId: "target",
    });
    API.setElements([source, target, targetLabel]);
    API.setSelectedElements([source]);
    API.executeAction(actionCopyStyles);
    const labelBefore = h.app.scene
      .getNonDeletedElementsMap()
      .get("targetLabel")!;

    API.setSelectedElements([
      h.app.scene.getNonDeletedElementsMap().get("target")!,
    ]);
    API.executeAction(actionPasteStyles);

    expect(
      h.app.scene.getNonDeletedElementsMap().get("target")!.backgroundColor,
    ).toBe("#ffc9c9");
    expect(h.app.scene.getNonDeletedElementsMap().get("targetLabel")!).toBe(
      labelBefore,
    );
  });

  it("copies arrowheads only between arrows", () => {
    const sourceArrow = API.createElement({
      type: "arrow",
      id: "sourceArrow",
      startArrowhead: "circle",
      endArrowhead: "triangle",
    });
    const targetArrow = API.createElement({
      type: "arrow",
      id: "targetArrow",
      startArrowhead: null,
      endArrowhead: "arrow",
    });
    API.setElements([sourceArrow, targetArrow]);
    API.setSelectedElements([sourceArrow]);
    API.executeAction(actionCopyStyles);

    API.setSelectedElements([
      h.app.scene.getNonDeletedElementsMap().get("targetArrow")!,
    ]);
    API.executeAction(actionPasteStyles);

    const next = h.app.scene
      .getNonDeletedElementsMap()
      .get("targetArrow")! as ExcalidrawArrowElement;
    expect(next.startArrowhead).toBe("circle");
    expect(next.endArrowhead).toBe("triangle");

    const rectSource = styledRect();
    API.setElements([...h.elements, rectSource]);
    API.setSelectedElements([
      h.app.scene.getNonDeletedElementsMap().get("source")!,
    ]);
    API.executeAction(actionCopyStyles);
    API.setSelectedElements([
      h.app.scene.getNonDeletedElementsMap().get("targetArrow")!,
    ]);
    API.executeAction(actionPasteStyles);

    const afterRect = h.app.scene
      .getNonDeletedElementsMap()
      .get("targetArrow")! as ExcalidrawArrowElement;
    expect(afterRect.startArrowhead).toBe("circle");
    expect(afterRect.endArrowhead).toBe("triangle");
    expect(afterRect.strokeColor).toBe("#1971c2");
  });

  it("forces transparent background and no roundness on frames", () => {
    const source = styledRect();
    const frame = API.createElement({ type: "frame", id: "frame" });
    API.setElements([source, frame]);
    API.setSelectedElements([source]);
    API.executeAction(actionCopyStyles);

    API.setSelectedElements([
      h.app.scene.getNonDeletedElementsMap().get("frame")!,
    ]);
    API.executeAction(actionPasteStyles);

    expect(h.app.scene.getNonDeletedElementsMap().get("frame")!).toMatchObject({
      backgroundColor: "transparent",
      roundness: null,
      strokeColor: "#1971c2",
    });
  });

  it("pasting via keyboard records one undo entry that undo/redo revert", () => {
    const source = styledRect();
    const target = API.createElement({ type: "rectangle", id: "target" });
    API.updateScene({
      elements: [source, target],
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    API.setSelectedElements([source]);
    Keyboard.withModifierKeys({ ctrl: true, alt: true }, () => {
      Keyboard.codePress(CODES.C);
    });
    API.setSelectedElements([
      h.app.scene.getNonDeletedElementsMap().get("target")!,
    ]);
    const undoBefore = API.getUndoStack().length;

    Keyboard.withModifierKeys({ ctrl: true, alt: true }, () => {
      Keyboard.codePress(CODES.V);
    });

    expect(
      h.app.scene.getNonDeletedElementsMap().get("target")!.backgroundColor,
    ).toBe("#ffc9c9");
    expect(API.getUndoStack().length).toBe(undoBefore + 1);

    Keyboard.undo();
    expect(
      h.app.scene.getNonDeletedElementsMap().get("target")!.backgroundColor,
    ).toBe(target.backgroundColor);

    Keyboard.redo();
    expect(
      h.app.scene.getNonDeletedElementsMap().get("target")!.backgroundColor,
    ).toBe("#ffc9c9");
  });
});
