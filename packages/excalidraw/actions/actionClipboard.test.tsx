import React from "react";
import { vi } from "vitest";

import { CODES, KEYS } from "@excalidraw/common";
import { CaptureUpdateAction } from "@excalidraw/element";

import {
  copyTextToSystemClipboard,
  copyToClipboard,
  readSystemClipboard,
} from "../clipboard";
import { exportCanvas } from "../data/index";
import { t } from "../i18n";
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

const getSceneElement = <T extends { id: string }>(element: T): T => {
  const sceneElement = h.app.scene
    .getElementsMapIncludingDeleted()
    .get(element.id);
  expect(sceneElement).toBeDefined();
  return sceneElement as unknown as T;
};

const copyToClipboardMock = vi.mocked(copyToClipboard);
const copyTextMock = vi.mocked(copyTextToSystemClipboard);
const readSystemClipboardMock = vi.mocked(readSystemClipboard);
const exportCanvasMock = vi.mocked(exportCanvas);

const namedError = (name: string, message = name) => {
  const error = new Error(message);
  error.name = name;
  return error;
};

describe("actionClipboard", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    copyToClipboardMock.mockResolvedValue(undefined);
    copyTextMock.mockResolvedValue(undefined);
    exportCanvasMock.mockResolvedValue(undefined as any);
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  describe("copy", () => {
    it("copies selected elements including bound text and frame children", async () => {
      const frame = API.createElement({
        type: "frame",
        id: "frame",
        width: 300,
        height: 300,
      });
      const child = API.createElement({
        type: "rectangle",
        id: "child",
        x: 10,
        y: 10,
        frameId: frame.id,
      });
      const container = API.createElement({
        type: "rectangle",
        id: "container",
        x: 500,
        boundElements: [{ type: "text", id: "label" }],
      });
      const label = API.createElement({
        type: "text",
        id: "label",
        text: "hi",
        containerId: container.id,
      });
      const other = API.createElement({ type: "ellipse", x: 900 });
      API.setElements([frame, child, container, label, other]);
      API.setSelectedElements([frame, container]);

      const result = await actionCopy.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toEqual({
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      expect(copyToClipboardMock).toHaveBeenCalledTimes(1);
      const [copied, files, event] = copyToClipboardMock.mock.calls[0];
      expect(copied.map((el) => el.id).sort()).toEqual(
        ["child", "container", "frame", "label"].sort(),
      );
      expect(files).toBe(h.app.files);
      expect(event).toBe(null);
    });

    it("surfaces clipboard errors as errorMessage", async () => {
      copyToClipboardMock.mockRejectedValueOnce(new Error("copy failed"));
      const rect = API.createElement({ type: "rectangle" });
      API.setElements([rect]);
      API.setSelectedElements([rect]);

      const result = await actionCopy.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
        appState: { errorMessage: "copy failed" },
      });
    });
  });

  describe("paste", () => {
    it("forwards clipboard contents to app.pasteFromClipboard", async () => {
      readSystemClipboardMock.mockResolvedValueOnce({
        "text/plain": "pasted text",
      });
      const pasteSpy = vi
        .spyOn(h.app, "pasteFromClipboard")
        .mockImplementation(async () => {});

      const result = await actionPaste.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toEqual({
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      expect(pasteSpy).toHaveBeenCalledTimes(1);
      const event = pasteSpy.mock.calls[0][0] as ClipboardEvent;
      expect(event.clipboardData?.getData("text/plain")).toBe("pasted text");
    });

    it.each(["AbortError", "NotAllowedError"])(
      "silently aborts on %s",
      async (name) => {
        readSystemClipboardMock.mockRejectedValueOnce(namedError(name));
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

    it("reports read failures", async () => {
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      readSystemClipboardMock.mockRejectedValueOnce(
        namedError("SecurityError", "nope"),
      );

      const result = await actionPaste.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
        appState: { errorMessage: t("errors.asyncPasteFailedOnRead") },
      });
      expect(consoleError).toHaveBeenCalledWith(
        "actionPaste SecurityError: nope",
      );
      consoleError.mockRestore();
    });

    it("reports parse failures", async () => {
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      readSystemClipboardMock.mockResolvedValueOnce({ "text/plain": "x" });
      vi.spyOn(h.app, "pasteFromClipboard").mockImplementation(() => {
        throw new Error("bad data");
      });

      const result = await actionPaste.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
        appState: { errorMessage: t("errors.asyncPasteFailedOnParse") },
      });
      consoleError.mockRestore();
    });
  });

  describe("cut", () => {
    it("matches Ctrl+X", () => {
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

    it("copies the selection and deletes it", () => {
      const a = API.createElement({ type: "rectangle", id: "a" });
      const b = API.createElement({ type: "ellipse", id: "b", x: 300 });
      API.setElements([a, b]);
      API.setSelectedElements([a]);

      API.executeAction(actionCut);

      expect(copyToClipboardMock).toHaveBeenCalledTimes(1);
      expect(copyToClipboardMock.mock.calls[0][0].map((el) => el.id)).toEqual([
        "a",
      ]);
      expect(getSceneElement(a).isDeleted).toBe(true);
      expect(getSceneElement(b).isDeleted).toBe(false);
    });
  });

  describe.each([
    {
      action: actionCopyAsPng,
      exportType: "clipboard",
      toastKey: "toast.copyToClipboardAsPng",
    },
    {
      action: actionCopyAsSvg,
      exportType: "clipboard-svg",
      toastKey: "toast.copyToClipboardAsSvg",
    },
  ] as const)("$action.name", ({ action, exportType, toastKey }) => {
    it("is enabled only when the scene has elements", () => {
      expect(action.predicate!([])).toBe(false);
      const rect = API.createElement({ type: "rectangle" });
      expect(action.predicate!([rect])).toBe(true);
    });

    it("exports the selection and shows a selection toast", async () => {
      const rect = API.createElement({ type: "rectangle", id: "rect" });
      const other = API.createElement({ type: "ellipse", x: 300 });
      API.setElements([rect, other]);
      API.setSelectedElements([rect]);

      const result = await action.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(exportCanvasMock).toHaveBeenCalledTimes(1);
      const [type, exportedElements, , files, opts] =
        exportCanvasMock.mock.calls[0];
      expect(type).toBe(exportType);
      expect(exportedElements.map((el) => el.id)).toEqual(["rect"]);
      expect(files).toBe(h.app.files);
      expect(opts.name).toBe(h.app.getName());
      expect((result as any).appState.toast.message).toBe(
        t(toastKey, {
          exportSelection: t("toast.selection"),
          exportColorScheme: t("buttons.lightMode"),
        }),
      );
    });

    it("exports the whole canvas in dark mode when nothing is selected", async () => {
      const rect = API.createElement({ type: "rectangle" });
      const other = API.createElement({ type: "ellipse", x: 300 });
      API.setElements([rect, other]);
      API.clearSelection();

      const result = await action.perform(
        h.app.scene.getElementsIncludingDeleted(),
        { ...h.state, exportWithDarkMode: true },
        null,
        h.app,
      );

      expect(exportCanvasMock.mock.calls[0][1]).toHaveLength(2);
      expect(exportCanvasMock.mock.calls[0][2].exportWithDarkMode).toBe(true);
      expect((result as any).appState.toast.message).toBe(
        t(toastKey, {
          exportSelection: t("toast.canvas"),
          exportColorScheme: t("buttons.darkMode"),
        }),
      );
    });

    it("reports export errors", async () => {
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      exportCanvasMock.mockRejectedValueOnce(new Error("export failed"));
      API.setElements([API.createElement({ type: "rectangle" })]);

      const result = await action.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        appState: { errorMessage: "export failed" },
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      consoleError.mockRestore();
    });
  });

  it("copyAsPng matches Alt+Shift+C", () => {
    const event = (shiftKey: boolean) =>
      new KeyboardEvent("keydown", {
        code: CODES.C,
        altKey: true,
        shiftKey,
      });
    expect(actionCopyAsPng.keyTest!(event(true))).toBe(true);
    expect(actionCopyAsPng.keyTest!(event(false))).toBe(false);
  });

  describe("copyText", () => {
    it("is enabled only when the selection contains text", () => {
      const rect = API.createElement({ type: "rectangle" });
      const text = API.createElement({ type: "text", text: "hello", x: 300 });
      API.setElements([rect, text]);

      API.setSelectedElements([rect]);
      expect(copyText.predicate!(h.elements, h.state, h.app.props, h.app)).toBe(
        false,
      );

      API.setSelectedElements([rect, text]);
      expect(copyText.predicate!(h.elements, h.state, h.app.props, h.app)).toBe(
        true,
      );
    });

    it("copies the text of selected text elements, including bound text", () => {
      const text1 = API.createElement({ type: "text", text: "first" });
      const container = API.createElement({
        type: "rectangle",
        id: "container",
        x: 300,
        boundElements: [{ type: "text", id: "label" }],
      });
      const label = API.createElement({
        type: "text",
        id: "label",
        text: "second",
        containerId: container.id,
      });
      API.setElements([text1, container, label]);
      API.setSelectedElements([text1, container]);

      API.executeAction(copyText);

      expect(copyTextMock).toHaveBeenCalledWith("first\n\nsecond");
    });

    it("throws a translated error when the clipboard write fails synchronously", () => {
      copyTextMock.mockImplementationOnce(() => {
        throw new Error("denied");
      });
      const text = API.createElement({ type: "text", text: "x" });
      API.setElements([text]);
      API.setSelectedElements([text]);

      expect(() =>
        copyText.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        ),
      ).toThrowError(t("errors.copyToSystemClipboardFailed"));
    });
  });
});
