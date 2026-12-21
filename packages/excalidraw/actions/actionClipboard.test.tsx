import { vi } from "vitest";

import { CODES, KEYS } from "@excalidraw/common";

import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import {
  copyTextToSystemClipboard,
  copyToClipboard,
  readSystemClipboard,
} from "../clipboard";
import { exportCanvas } from "../data/index";
import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { render } from "../tests/test-utils";

import {
  actionCopy,
  actionCopyAsPng,
  actionCopyAsSvg,
  actionCut,
  actionPaste,
  copyText,
} from "./actionClipboard";

vi.mock("../clipboard", async (importOriginal) => {
  const module = await importOriginal<typeof import("../clipboard")>();
  return {
    ...module,
    probablySupportsClipboardWriteText: true,
    probablySupportsClipboardBlob: true,
    copyToClipboard: vi.fn(),
    copyTextToSystemClipboard: vi.fn(),
    readSystemClipboard: vi.fn(),
  };
});

vi.mock("../data/index", async (importOriginal) => {
  const module = await importOriginal<typeof import("../data/index")>();
  return {
    ...module,
    exportCanvas: vi.fn(),
  };
});

const { h } = window;

const copyToClipboardMock = vi.mocked(copyToClipboard);
const copyTextMock = vi.mocked(copyTextToSystemClipboard);
const readClipboardMock = vi.mocked(readSystemClipboard);
const exportCanvasMock = vi.mocked(exportCanvas);

const getElement = (id: string) =>
  h.elements.find((el) => el.id === id)! as NonDeletedExcalidrawElement;

const createScene = () => {
  const rect = API.createElement({
    type: "rectangle",
    id: "rect",
    width: 100,
    height: 100,
    boundElements: [{ id: "label", type: "text" }],
  });
  const label = API.createElement({
    type: "text",
    id: "label",
    text: "label",
    containerId: "rect",
  });
  const text = API.createElement({
    type: "text",
    id: "text",
    x: 300,
    text: "hello",
  });
  const ellipse = API.createElement({ type: "ellipse", id: "ellipse", x: 500 });
  API.setElements([rect, label, text, ellipse]);
};

const withoutCanvas = async (fn: () => Promise<unknown>) => {
  const canvas = h.app.canvas;
  (h.app as any).canvas = null;
  try {
    return await fn();
  } finally {
    (h.app as any).canvas = canvas;
  }
};

describe("actionClipboard", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    copyToClipboardMock.mockResolvedValue(undefined);
    copyTextMock.mockResolvedValue(undefined);
    exportCanvasMock.mockResolvedValue(undefined);
    await render(<Excalidraw handleKeyboardGlobally={true} />);
    createScene();
  });

  describe("copy", () => {
    it("copies the selected elements including bound text", async () => {
      API.setSelectedElements([getElement("rect")]);

      const result = await actionCopy.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(copyToClipboardMock).toHaveBeenCalledTimes(1);
      const [copied, files, event] = copyToClipboardMock.mock.calls[0];
      expect(copied.map((el) => el.id).sort()).toEqual(["label", "rect"]);
      expect(files).toBe(h.app.files);
      expect(event).toBe(null);
      expect(result).toEqual({ captureUpdate: "EVENTUALLY" });
    });

    it("surfaces clipboard failures as an error message", async () => {
      API.setSelectedElements([getElement("ellipse")]);
      copyToClipboardMock.mockRejectedValueOnce(new Error("write blocked"));

      const result = await actionCopy.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        appState: { errorMessage: "write blocked" },
      });
    });
  });

  describe("paste", () => {
    it("forwards the clipboard contents to the app as a paste event", async () => {
      readClipboardMock.mockResolvedValueOnce({ "text/plain": "pasted" });
      const pasteSpy = vi
        .spyOn(h.app, "pasteFromClipboard")
        .mockImplementation(async () => {});

      const result = await actionPaste.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(pasteSpy).toHaveBeenCalledTimes(1);
      const event = pasteSpy.mock.calls[0][0] as ClipboardEvent;
      expect(event.clipboardData?.getData("text/plain")).toBe("pasted");
      expect(result).toEqual({ captureUpdate: "EVENTUALLY" });
    });

    it.each(["AbortError", "NotAllowedError"])(
      "silently returns false on %s",
      async (name) => {
        readClipboardMock.mockRejectedValueOnce(
          Object.assign(new Error("nope"), { name }),
        );

        const result = await actionPaste.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        );

        expect(result).toBe(false);
      },
    );

    it("shows a read error for other clipboard read failures", async () => {
      readClipboardMock.mockRejectedValueOnce(new TypeError("broken"));
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      const result = await actionPaste.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        appState: {
          errorMessage: "Couldn't paste (couldn't read from system clipboard).",
        },
      });
      expect(consoleError).toHaveBeenCalledWith(
        "actionPaste TypeError: broken",
      );
      consoleError.mockRestore();
    });

    it("shows a parse error when pasteFromClipboard throws synchronously", async () => {
      readClipboardMock.mockResolvedValueOnce({ "text/plain": "x" });
      vi.spyOn(h.app, "pasteFromClipboard").mockImplementation(() => {
        throw new Error("parse");
      });
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      const result = await actionPaste.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        appState: { errorMessage: "Couldn't paste." },
      });
      consoleError.mockRestore();
    });
  });

  describe("cut", () => {
    it("copies and then deletes the selection", () => {
      API.setSelectedElements([getElement("rect")]);

      API.executeAction(actionCut);

      expect(copyToClipboardMock).toHaveBeenCalledTimes(1);
      expect(
        copyToClipboardMock.mock.calls[0][0].map((el) => el.id).sort(),
      ).toEqual(["label", "rect"]);
      expect(getElement("rect").isDeleted).toBe(true);
      expect(getElement("label").isDeleted).toBe(true);
      expect(getElement("ellipse").isDeleted).toBe(false);
    });

    it("maps Ctrl+X", () => {
      expect(
        actionCut.keyTest!(
          new KeyboardEvent("keydown", { key: KEYS.X, ctrlKey: true }),
          h.state,
          h.elements,
          h.app,
        ),
      ).toBe(true);
      expect(
        actionCut.keyTest!(
          new KeyboardEvent("keydown", { key: KEYS.X }),
          h.state,
          h.elements,
          h.app,
        ),
      ).toBe(false);
    });
  });

  describe("copyAsSvg", () => {
    it("is enabled only when there are elements", () => {
      expect(actionCopyAsSvg.predicate!(h.elements)).toBe(true);
      expect(actionCopyAsSvg.predicate!([])).toBe(false);
    });

    it("exports the selection as SVG and reports it in a toast", async () => {
      API.setSelectedElements([getElement("ellipse")]);

      const result = await actionCopyAsSvg.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(exportCanvasMock).toHaveBeenCalledTimes(1);
      const [type, exported, , files, opts] = exportCanvasMock.mock.calls[0];
      expect(type).toBe("clipboard-svg");
      expect(exported.map((el) => el.id)).toEqual(["ellipse"]);
      expect(files).toBe(h.app.files);
      expect(opts.name).toBe(h.app.getName());
      expect(result).toMatchObject({
        appState: {
          toast: {
            message: "Copied selection to clipboard as SVG\n(Light mode)",
          },
        },
      });
    });

    it("exports the whole canvas in dark mode when nothing is selected", async () => {
      API.setSelectedElements([]);

      const result = await actionCopyAsSvg.perform(
        h.app.scene.getElementsIncludingDeleted(),
        { ...h.state, exportWithDarkMode: true },
        null,
        h.app,
      );

      expect(exportCanvasMock.mock.calls[0][1]).toHaveLength(4);
      expect(exportCanvasMock.mock.calls[0][2].exportWithDarkMode).toBe(true);
      expect(result).toMatchObject({
        appState: {
          toast: { message: "Copied canvas to clipboard as SVG\n(Dark mode)" },
        },
      });
    });

    it("surfaces export failures as an error message", async () => {
      exportCanvasMock.mockRejectedValueOnce(new Error("svg failed"));
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      const result = await actionCopyAsSvg.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        appState: { errorMessage: "svg failed" },
      });
      consoleError.mockRestore();
    });

    it("does nothing without a canvas", async () => {
      const result = await withoutCanvas(() =>
        actionCopyAsSvg.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        ),
      );

      expect(exportCanvasMock).not.toHaveBeenCalled();
      expect(result).toEqual({ captureUpdate: "EVENTUALLY" });
    });
  });

  describe("copyAsPng", () => {
    it("is enabled only when there are elements", () => {
      expect(actionCopyAsPng.predicate!(h.elements)).toBe(true);
      expect(actionCopyAsPng.predicate!([])).toBe(false);
    });

    it("maps Alt+Shift+C", () => {
      expect(
        actionCopyAsPng.keyTest!(
          new KeyboardEvent("keydown", {
            code: CODES.C,
            altKey: true,
            shiftKey: true,
          }),
        ),
      ).toBe(true);
      expect(
        actionCopyAsPng.keyTest!(
          new KeyboardEvent("keydown", { code: CODES.C, altKey: true }),
        ),
      ).toBe(false);
    });

    it("exports the selection as PNG and reports it in a toast", async () => {
      API.setSelectedElements([getElement("rect")]);

      const result = await actionCopyAsPng.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      const [type, exported] = exportCanvasMock.mock.calls[0];
      expect(type).toBe("clipboard");
      expect(exported.map((el) => el.id).sort()).toEqual(["label", "rect"]);
      expect(result).toMatchObject({
        appState: {
          toast: {
            message: "Copied selection to clipboard as PNG\n(Light mode)",
          },
        },
      });
    });

    it("reports the canvas in dark mode when nothing is selected", async () => {
      API.setSelectedElements([]);

      const result = await actionCopyAsPng.perform(
        h.app.scene.getElementsIncludingDeleted(),
        { ...h.state, exportWithDarkMode: true },
        null,
        h.app,
      );

      expect(exportCanvasMock.mock.calls[0][2].exportWithDarkMode).toBe(true);
      expect(result).toMatchObject({
        appState: {
          toast: { message: "Copied canvas to clipboard as PNG\n(Dark mode)" },
        },
      });
    });

    it("surfaces export failures as an error message", async () => {
      exportCanvasMock.mockRejectedValueOnce(new Error("png failed"));
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      const result = await actionCopyAsPng.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        appState: { errorMessage: "png failed" },
      });
      consoleError.mockRestore();
    });

    it("does nothing without a canvas", async () => {
      const result = await withoutCanvas(() =>
        actionCopyAsPng.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        ),
      );

      expect(exportCanvasMock).not.toHaveBeenCalled();
      expect(result).toEqual({ captureUpdate: "EVENTUALLY" });
    });
  });

  describe("copyText", () => {
    it("is enabled only when the selection contains text", () => {
      API.setSelectedElements([getElement("ellipse")]);
      expect(copyText.predicate!(h.elements, h.state, h.app.props, h.app)).toBe(
        false,
      );

      API.setSelectedElements([getElement("rect")]);
      expect(copyText.predicate!(h.elements, h.state, h.app.props, h.app)).toBe(
        true,
      );
    });

    it("copies the text of all selected text elements", () => {
      API.setSelectedElements([getElement("rect"), getElement("text")]);

      API.executeAction(copyText);

      expect(copyTextMock).toHaveBeenCalledTimes(1);
      expect(
        (copyTextMock.mock.calls[0][0] as string).split("\n\n").sort(),
      ).toEqual(["hello", "label"]);
    });
  });
});
