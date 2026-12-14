import { vi } from "vitest";

import { CODES, KEYS } from "@excalidraw/common";

import { CaptureUpdateAction } from "@excalidraw/element";

import {
  copyTextToSystemClipboard,
  copyToClipboard,
  readSystemClipboard,
} from "../clipboard";
import { exportCanvas } from "../data/index";
import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { Keyboard } from "../tests/helpers/ui";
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
    copyToClipboard: vi.fn(() => Promise.resolve()),
    copyTextToSystemClipboard: vi.fn(() => Promise.resolve()),
    readSystemClipboard: vi.fn(() => Promise.resolve({})),
  };
});

vi.mock("../data/index", async (importOriginal) => {
  const module = await importOriginal<typeof import("../data/index")>();
  return {
    ...module,
    exportCanvas: vi.fn(() => Promise.resolve()),
  };
});

const copyToClipboardMock = vi.mocked(copyToClipboard);
const copyTextMock = vi.mocked(copyTextToSystemClipboard);
const readSystemClipboardMock = vi.mocked(readSystemClipboard);
const exportCanvasMock = vi.mocked(exportCanvas);

const { h } = window;

const setupFrameScene = () => {
  const frame = API.createElement({
    type: "frame",
    id: "frame",
    width: 300,
    height: 300,
  });
  const child = API.createElement({
    type: "rectangle",
    id: "child",
    frameId: "frame",
  });
  const container = API.createElement({
    type: "rectangle",
    id: "container",
    boundElements: [{ type: "text", id: "label" }],
  });
  const label = API.createElement({
    type: "text",
    id: "label",
    text: "label",
    containerId: "container",
  });
  const other = API.createElement({ type: "ellipse", id: "other" });
  API.setElements([frame, child, container, label, other]);
  return { frame, child, container, label, other };
};

describe("actionClipboard", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  describe("copy", () => {
    it("copies selected elements with bound text and frame children", async () => {
      const { frame, container } = setupFrameScene();
      API.setSelectedElements([frame, container]);

      const result = await actionCopy.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(copyToClipboardMock).toHaveBeenCalledTimes(1);
      const [copied, files, event] = copyToClipboardMock.mock.calls[0];
      expect(copied.map((el) => el.id).sort()).toEqual(
        ["child", "container", "frame", "label"].sort(),
      );
      expect(files).toBe(h.app.files);
      expect(event).toBe(null);
      expect(result).toEqual({
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });

    it("surfaces clipboard errors as errorMessage", async () => {
      copyToClipboardMock.mockRejectedValueOnce(new Error("no clipboard"));
      const { other } = setupFrameScene();
      API.setSelectedElements([other]);

      const result = await actionCopy.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        appState: { errorMessage: "no clipboard" },
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });
  });

  describe("paste", () => {
    it("passes the system clipboard contents to app.pasteFromClipboard", async () => {
      readSystemClipboardMock.mockResolvedValueOnce({ "text/plain": "hello" });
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
      expect(event.clipboardData?.getData("text/plain")).toBe("hello");
      expect(result).toEqual({
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });

    it.each(["AbortError", "NotAllowedError"])(
      "silently aborts on %s",
      async (name) => {
        readSystemClipboardMock.mockRejectedValueOnce(
          Object.assign(new Error(name), { name }),
        );
        const pasteSpy = vi.spyOn(h.app, "pasteFromClipboard");

        const result = await actionPaste.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        );

        expect(result).toBe(false);
        expect(pasteSpy).not.toHaveBeenCalled();
      },
    );

    it("reports a read error for other clipboard failures", async () => {
      readSystemClipboardMock.mockRejectedValueOnce(
        Object.assign(new Error("TypeError"), { name: "TypeError" }),
      );
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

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
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it("reports a parse error when pasting throws", async () => {
      readSystemClipboardMock.mockResolvedValueOnce({ "text/plain": "x" });
      vi.spyOn(h.app, "pasteFromClipboard").mockImplementation(() => {
        throw new Error("bad data");
      });
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      const result = await actionPaste.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        appState: { errorMessage: "Couldn't paste." },
      });
      errorSpy.mockRestore();
    });
  });

  describe("cut", () => {
    it("keyTest matches Ctrl+X only", () => {
      expect(
        actionCut.keyTest!(
          { ctrlKey: true, key: KEYS.X } as KeyboardEvent,
          h.state,
          h.elements,
          h.app,
        ),
      ).toBe(true);
      expect(
        actionCut.keyTest!(
          { ctrlKey: false, key: KEYS.X } as KeyboardEvent,
          h.state,
          h.elements,
          h.app,
        ),
      ).toBe(false);
      expect(
        actionCut.keyTest!(
          { ctrlKey: true, key: KEYS.C } as KeyboardEvent,
          h.state,
          h.elements,
          h.app,
        ),
      ).toBe(false);
    });

    it("copies then deletes the selection via Ctrl+X", () => {
      const { other, container } = setupFrameScene();
      API.setSelectedElements([other]);

      Keyboard.withModifierKeys({ ctrl: true }, () => {
        Keyboard.keyPress(KEYS.X);
      });

      expect(copyToClipboardMock).toHaveBeenCalledTimes(1);
      expect(copyToClipboardMock.mock.calls[0][0].map((el) => el.id)).toEqual([
        "other",
      ]);
      expect(h.elements.find((el) => el.id === other.id)!.isDeleted).toBe(true);
      expect(h.elements.find((el) => el.id === container.id)!.isDeleted).toBe(
        false,
      );
    });
  });

  describe("copyAsSvg", () => {
    it("predicate requires at least one element", () => {
      expect(actionCopyAsSvg.predicate!([])).toBe(false);
      setupFrameScene();
      expect(
        actionCopyAsSvg.predicate!(h.app.scene.getElementsIncludingDeleted()),
      ).toBe(true);
    });

    it("exports the selection as SVG to the clipboard and toasts", async () => {
      const { other } = setupFrameScene();
      API.setSelectedElements([other]);

      const result = await actionCopyAsSvg.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(exportCanvasMock).toHaveBeenCalledTimes(1);
      const [type, exported, , files, opts] = exportCanvasMock.mock.calls[0];
      expect(type).toBe("clipboard-svg");
      expect(exported.map((el) => el.id)).toEqual(["other"]);
      expect(files).toBe(h.app.files);
      expect(opts).toMatchObject({
        exportingFrame: null,
        name: h.app.getName(),
      });
      expect(result).toEqual({
        appState: {
          toast: {
            message: "Copied selection to clipboard as SVG\n(Light mode)",
          },
        },
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });

    it("exports the whole canvas in dark mode when nothing is selected", async () => {
      setupFrameScene();
      API.setSelectedElements([]);

      const result = await actionCopyAsSvg.perform(
        h.app.scene.getElementsIncludingDeleted(),
        { ...h.state, exportWithDarkMode: true },
        null,
        h.app,
      );

      expect(exportCanvasMock.mock.calls[0][1]).toHaveLength(5);
      expect(exportCanvasMock.mock.calls[0][2]).toMatchObject({
        exportWithDarkMode: true,
      });
      expect(result).toMatchObject({
        appState: {
          toast: { message: "Copied canvas to clipboard as SVG\n(Dark mode)" },
        },
      });
    });

    it("surfaces export errors as errorMessage", async () => {
      exportCanvasMock.mockRejectedValueOnce(new Error("svg failed"));
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      setupFrameScene();

      const result = await actionCopyAsSvg.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toEqual({
        appState: { errorMessage: "svg failed" },
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      errorSpy.mockRestore();
    });
  });

  describe("copyAsPng", () => {
    it("keyTest matches Alt+Shift+C by code", () => {
      expect(
        actionCopyAsPng.keyTest!({
          code: CODES.C,
          altKey: true,
          shiftKey: true,
        } as KeyboardEvent),
      ).toBe(true);
      expect(
        actionCopyAsPng.keyTest!({
          code: CODES.C,
          altKey: true,
          shiftKey: false,
        } as KeyboardEvent),
      ).toBe(false);
    });

    it("predicate requires at least one element", () => {
      expect(actionCopyAsPng.predicate!([])).toBe(false);
      setupFrameScene();
      expect(
        actionCopyAsPng.predicate!(h.app.scene.getElementsIncludingDeleted()),
      ).toBe(true);
    });

    it("exports a selected frame as PNG with its contents", async () => {
      const { frame } = setupFrameScene();
      API.setSelectedElements([frame]);

      const result = await actionCopyAsPng.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      const [type, exported, , , opts] = exportCanvasMock.mock.calls[0];
      expect(type).toBe("clipboard");
      expect(exported.map((el) => el.id)).toContain("child");
      expect(opts.exportingFrame?.id).toBe(frame.id);
      expect(result).toMatchObject({
        appState: {
          toast: {
            message: "Copied selection to clipboard as PNG\n(Light mode)",
          },
        },
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });

    it("surfaces export errors as errorMessage", async () => {
      exportCanvasMock.mockRejectedValueOnce(new Error("png failed"));
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      setupFrameScene();

      const result = await actionCopyAsPng.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        appState: { errorMessage: "png failed" },
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      errorSpy.mockRestore();
    });
  });

  describe("copyText", () => {
    it("predicate requires a selected text element (incl. bound text)", () => {
      const { container, other } = setupFrameScene();

      API.setSelectedElements([other]);
      expect(
        copyText.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);

      API.setSelectedElements([container]);
      expect(
        copyText.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(true);
    });

    it("copies the text of selected text elements", () => {
      const text = API.createElement({
        type: "text",
        id: "t1",
        text: "first",
      });
      const text2 = API.createElement({
        type: "text",
        id: "t2",
        text: "second",
      });
      API.setElements([text, text2]);
      API.setSelectedElements([text, text2]);

      const result = copyText.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(copyTextMock).toHaveBeenCalledWith("first\n\nsecond");
      expect(result).toEqual({
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });
  });
});
