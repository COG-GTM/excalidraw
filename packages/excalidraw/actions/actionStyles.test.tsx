import { fireEvent } from "@testing-library/react";

import { CODES, FONT_FAMILY, ROUNDNESS } from "@excalidraw/common";
import { CaptureUpdateAction } from "@excalidraw/element";

import type {
  ExcalidrawArrowElement,
  ExcalidrawTextElement,
} from "@excalidraw/element/types";

import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { Keyboard } from "../tests/helpers/ui";
import { render } from "../tests/test-utils";

import * as styles from "./actionStyles";

const { actionCopyStyles, actionPasteStyles } = styles;

const { h } = window;

beforeEach(async () => {
  await render(<Excalidraw handleKeyboardGlobally={true} />);
});

// copiedStyles is module state shared across tests, so this must run first
describe("before anything is copied", () => {
  it("pasting does not modify elements", () => {
    expect(styles.copiedStyles).toBe("{}");
    API.updateScene({
      elements: [API.createElement({ id: "target", strokeColor: "#000000" })],
      captureUpdate: CaptureUpdateAction.NEVER,
    });

    API.setSelectedElements([h.app.scene.getElement("target")!]);
    API.executeAction(actionPasteStyles);

    expect(h.app.scene.getElement("target")!.strokeColor).toBe("#000000");
  });
});

describe("actionCopyStyles", () => {
  it("keeps previously copied styles when nothing is selected", () => {
    API.updateScene({
      elements: [API.createElement({ id: "rect", strokeColor: "#e03131" })],
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    API.setSelectedElements([h.app.scene.getElement("rect")!]);
    API.executeAction(actionCopyStyles);
    const before = styles.copiedStyles;
    expect(JSON.parse(before)[0].strokeColor).toBe("#e03131");
    API.setAppState({ toast: null });

    API.setSelectedElements([]);
    API.executeAction(actionCopyStyles);

    expect(styles.copiedStyles).toBe(before);
    expect(h.state.toast?.message).toBe("Copied styles.");
  });

  it("copies the selected element and its bound text", () => {
    API.updateScene({
      elements: [
        API.createElement({
          id: "container",
          boundElements: [{ id: "label", type: "text" }],
        }),
        API.createElement({
          type: "text",
          id: "label",
          text: "hi",
          containerId: "container",
        }),
      ],
      captureUpdate: CaptureUpdateAction.NEVER,
    });

    API.setSelectedElements([h.app.scene.getElement("container")!]);
    API.executeAction(actionCopyStyles);

    const copied = JSON.parse(styles.copiedStyles);
    expect(copied.map((el: { id: string }) => el.id)).toEqual([
      "container",
      "label",
    ]);
  });

  it("matches Ctrl+Alt+C by event code", () => {
    expect(
      actionCopyStyles.keyTest!({
        ctrlKey: true,
        altKey: true,
        code: CODES.C,
      } as KeyboardEvent),
    ).toBe(true);
    expect(
      actionCopyStyles.keyTest!({
        ctrlKey: true,
        altKey: false,
        code: CODES.C,
      } as KeyboardEvent),
    ).toBe(false);
  });
});

describe("actionPasteStyles", () => {
  it("applies the copied generic styles to every selected element", () => {
    API.updateScene({
      elements: [
        API.createElement({
          id: "source",
          strokeColor: "#e03131",
          backgroundColor: "#ffc9c9",
          fillStyle: "cross-hatch",
          strokeWidth: 4,
          strokeStyle: "dashed",
          roughness: 2,
          opacity: 60,
        }),
        API.createElement({ type: "ellipse", id: "t1" }),
        API.createElement({ type: "diamond", id: "t2" }),
        API.createElement({ id: "untouched" }),
      ],
      captureUpdate: CaptureUpdateAction.NEVER,
    });

    API.setSelectedElements([h.app.scene.getElement("source")!]);
    API.executeAction(actionCopyStyles);
    API.setSelectedElements([
      h.app.scene.getElement("t1")!,
      h.app.scene.getElement("t2")!,
    ]);
    API.executeAction(actionPasteStyles);

    for (const id of ["t1", "t2"]) {
      expect(h.app.scene.getElement(id)!).toMatchObject({
        strokeColor: "#e03131",
        backgroundColor: "#ffc9c9",
        fillStyle: "cross-hatch",
        strokeWidth: 4,
        strokeStyle: "dashed",
        roughness: 2,
        opacity: 60,
      });
    }
    expect(h.app.scene.getElement("untouched")!.strokeColor).not.toBe(
      "#e03131",
    );
  });

  it("keeps compatible roundness and falls back to the target default", () => {
    API.updateScene({
      elements: [
        API.createElement({
          id: "source",
          roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
        }),
        API.createElement({ id: "rect", roundness: null }),
        API.createElement({ type: "diamond", id: "diamond", roundness: null }),
      ],
      captureUpdate: CaptureUpdateAction.NEVER,
    });

    API.setSelectedElements([h.app.scene.getElement("source")!]);
    API.executeAction(actionCopyStyles);
    API.setSelectedElements([
      h.app.scene.getElement("rect")!,
      h.app.scene.getElement("diamond")!,
    ]);
    API.executeAction(actionPasteStyles);

    expect(h.app.scene.getElement("rect")!.roundness).toEqual({
      type: ROUNDNESS.ADAPTIVE_RADIUS,
    });
    expect(h.app.scene.getElement("diamond")!.roundness).toEqual({
      type: ROUNDNESS.PROPORTIONAL_RADIUS,
    });
  });

  it("clears roundness when the source is sharp", () => {
    API.updateScene({
      elements: [
        API.createElement({ id: "source", roundness: null }),
        API.createElement({
          id: "target",
          roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
        }),
      ],
      captureUpdate: CaptureUpdateAction.NEVER,
    });

    API.setSelectedElements([h.app.scene.getElement("source")!]);
    API.executeAction(actionCopyStyles);
    API.setSelectedElements([h.app.scene.getElement("target")!]);
    API.executeAction(actionPasteStyles);

    expect(h.app.scene.getElement("target")!.roundness).toBe(null);
  });

  it("copies font properties between text elements", () => {
    API.updateScene({
      elements: [
        API.createElement({
          type: "text",
          id: "source",
          text: "source",
          fontSize: 36,
          fontFamily: FONT_FAMILY.Nunito,
          textAlign: "center",
        }),
        API.createElement({
          type: "text",
          id: "target",
          text: "target",
          fontSize: 16,
          fontFamily: FONT_FAMILY.Excalifont,
          textAlign: "left",
        }),
      ],
      captureUpdate: CaptureUpdateAction.NEVER,
    });

    API.setSelectedElements([h.app.scene.getElement("source")!]);
    API.executeAction(actionCopyStyles);
    API.setSelectedElements([h.app.scene.getElement("target")!]);
    API.executeAction(actionPasteStyles);

    const target = h.app.scene.getElement("target")! as ExcalidrawTextElement;
    const source = h.app.scene.getElement("source")! as ExcalidrawTextElement;
    expect(target.fontSize).toBe(36);
    expect(target.fontFamily).toBe(FONT_FAMILY.Nunito);
    expect(target.textAlign).toBe("center");
    expect(target.lineHeight).toBe(source.lineHeight);
  });

  it("uses default font properties when pasting non-text styles onto text", () => {
    API.updateScene({
      elements: [
        API.createElement({ id: "source", strokeColor: "#1971c2" }),
        API.createElement({
          type: "text",
          id: "target",
          text: "target",
          fontSize: 40,
          textAlign: "right",
        }),
      ],
      captureUpdate: CaptureUpdateAction.NEVER,
    });

    API.setSelectedElements([h.app.scene.getElement("source")!]);
    API.executeAction(actionCopyStyles);
    API.setSelectedElements([h.app.scene.getElement("target")!]);
    API.executeAction(actionPasteStyles);

    expect(h.app.scene.getElement("target")!).toMatchObject({
      strokeColor: "#1971c2",
      fontSize: 20,
      textAlign: "left",
    });
  });

  it("applies bound text styles to the bound text of the target container", () => {
    API.updateScene({
      elements: [
        API.createElement({
          id: "srcContainer",
          boundElements: [{ id: "srcLabel", type: "text" }],
        }),
        API.createElement({
          type: "text",
          id: "srcLabel",
          text: "a",
          containerId: "srcContainer",
          strokeColor: "#2f9e44",
          fontSize: 28,
        }),
        API.createElement({
          id: "dstContainer",
          x: 300,
          boundElements: [{ id: "dstLabel", type: "text" }],
        }),
        API.createElement({
          type: "text",
          id: "dstLabel",
          text: "b",
          containerId: "dstContainer",
        }),
      ],
      captureUpdate: CaptureUpdateAction.NEVER,
    });

    API.setSelectedElements([h.app.scene.getElement("srcContainer")!]);
    API.executeAction(actionCopyStyles);
    API.setSelectedElements([h.app.scene.getElement("dstContainer")!]);
    API.executeAction(actionPasteStyles);

    expect(h.app.scene.getElement("dstLabel")!).toMatchObject({
      strokeColor: "#2f9e44",
      fontSize: 28,
    });
  });

  it("leaves bound text untouched when the source had no bound text", () => {
    API.updateScene({
      elements: [
        API.createElement({ id: "source", strokeColor: "#f08c00" }),
        API.createElement({
          id: "container",
          boundElements: [{ id: "label", type: "text" }],
        }),
        API.createElement({
          type: "text",
          id: "label",
          text: "b",
          containerId: "container",
          strokeColor: "#1e1e1e",
        }),
      ],
      captureUpdate: CaptureUpdateAction.NEVER,
    });

    API.setSelectedElements([h.app.scene.getElement("source")!]);
    API.executeAction(actionCopyStyles);
    API.setSelectedElements([h.app.scene.getElement("container")!]);
    API.executeAction(actionPasteStyles);

    expect(h.app.scene.getElement("container")!.strokeColor).toBe("#f08c00");
    expect(h.app.scene.getElement("label")!.strokeColor).toBe("#1e1e1e");
  });

  it("copies arrowheads between arrows only", () => {
    API.updateScene({
      elements: [
        API.createElement({
          type: "arrow",
          id: "source",
          startArrowhead: "circle",
          endArrowhead: "triangle",
        }),
        API.createElement({
          type: "arrow",
          id: "target",
          startArrowhead: null,
          endArrowhead: "arrow",
        }),
      ],
      captureUpdate: CaptureUpdateAction.NEVER,
    });

    API.setSelectedElements([h.app.scene.getElement("source")!]);
    API.executeAction(actionCopyStyles);
    API.setSelectedElements([h.app.scene.getElement("target")!]);
    API.executeAction(actionPasteStyles);

    const target = h.app.scene.getElement("target")! as ExcalidrawArrowElement;
    expect(target.startArrowhead).toBe("circle");
    expect(target.endArrowhead).toBe("triangle");
  });

  it("keeps frames transparent and sharp", () => {
    API.updateScene({
      elements: [
        API.createElement({
          id: "source",
          backgroundColor: "#ffc9c9",
          roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
          strokeColor: "#e03131",
        }),
        API.createElement({ type: "frame", id: "frame", x: 300 }),
      ],
      captureUpdate: CaptureUpdateAction.NEVER,
    });

    API.setSelectedElements([h.app.scene.getElement("source")!]);
    API.executeAction(actionCopyStyles);
    API.setSelectedElements([h.app.scene.getElement("frame")!]);
    API.executeAction(actionPasteStyles);

    expect(h.app.scene.getElement("frame")!).toMatchObject({
      backgroundColor: "transparent",
      roundness: null,
      strokeColor: "#e03131",
    });
  });

  it("is triggered by Ctrl+Alt+V and is undoable in one step", () => {
    API.updateScene({
      elements: [
        API.createElement({ id: "source", strokeColor: "#9c36b5" }),
        API.createElement({ id: "target", x: 300, strokeColor: "#1e1e1e" }),
      ],
      captureUpdate: CaptureUpdateAction.NEVER,
    });

    API.setSelectedElements([h.app.scene.getElement("source")!]);
    fireEvent.keyDown(document, { ctrlKey: true, altKey: true, code: CODES.C });

    API.setSelectedElements([h.app.scene.getElement("target")!]);
    const undoBefore = API.getUndoStack().length;
    fireEvent.keyDown(document, { ctrlKey: true, altKey: true, code: CODES.V });

    expect(h.app.scene.getElement("target")!.strokeColor).toBe("#9c36b5");
    expect(API.getUndoStack().length).toBe(undoBefore + 1);

    Keyboard.undo();
    expect(h.app.scene.getElement("target")!.strokeColor).toBe("#1e1e1e");

    Keyboard.redo();
    expect(h.app.scene.getElement("target")!.strokeColor).toBe("#9c36b5");
  });
});
