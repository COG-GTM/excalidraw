import { vi } from "vitest";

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
import { render, waitFor } from "../tests/test-utils";

import {
  actionCopy,
  actionCopyAsPng,
  actionCopyAsSvg,
  actionCut,
  actionPaste,
  copyText,
} from "./actionClipboard";

import type { AppClassProperties } from "../types";

vi.mock("../clipboard", async (importOriginal) => {
  const module = await importOriginal<typeof import("../clipboard")>();
  return {
    ...module,
    probablySupportsClipboardWriteText: true,
    probablySupportsClipboardBlob: true,
    copyToClipboard: vi.fn().mockResolvedValue(undefined),
    copyTextToSystemClipboard: vi.fn().mockResolvedValue(undefined),
    readSystemClipboard: vi.fn().mockResolvedValue({}),
  };
});

vi.mock("../data/index", async (importOriginal) => {
  const module = await importOriginal<typeof import("../data/index")>();
  return {
    ...module,
    exportCanvas: vi.fn().mockResolvedValue(undefined),
  };
});

const { h } = window;

const copyToClipboardMock = vi.mocked(copyToClipboard);
const copyTextMock = vi.mocked(copyTextToSystemClipboard);
const readSystemClipboardMock = vi.mocked(readSystemClipboard);
const exportCanvasMock = vi.mocked(exportCanvas);

const createScene = () => {
  const frame = API.createElement({
    type: "frame",
    id: "frame",
    x: 0,
    y: 0,
    width: 300,
    height: 300,
  });
  const child = API.createElement({ id: "child", x: 10, frameId: "frame" });
  const container = API.createElement({
    id: "container",
    x: 400,
    boundElements: [{ id: "label", type: "text" }],
  });
  const label = API.createElement({
    type: "text",
    id: "label",
    text: "label",
    containerId: "container",
  });
  const text = API.createElement({ type: "text", id: "text", text: "free" });
  API.updateScene({
    elements: [frame, child, container, label, text],
    captureUpdate: CaptureUpdateAction.NEVER,
  });
  return { frame, child, container, label, text };
};

const namedError = (name: string, message = name) =>
  Object.assign(new Error(message), { name });

beforeEach(async () => {
  vi.clearAllMocks();
  await render(<Excalidraw handleKeyboardGlobally={true} />);
});

describe("actionCopy", () => {
  it("copies the selection including bound text and frame children", async () => {
    const { frame, container } = createScene();
    API.setSelectedElements([frame, container]);

    const result = await actionCopy.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );

    expect(result).toEqual({ captureUpdate: CaptureUpdateAction.EVENTUALLY });
    const [copied, files] = copyToClipboardMock.mock.calls[0];
    expect(copied.map((el) => el.id).sort()).toEqual(
      ["child", "container", "frame", "label"].sort(),
    );
    expect(files).toBe(h.app.files);
  });

  it("surfaces clipboard errors as an error message", async () => {
    const { text } = createScene();
    API.setSelectedElements([text]);
    copyToClipboardMock.mockRejectedValueOnce(new Error("no clipboard"));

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

describe("actionPaste", () => {
  it("pastes the system clipboard contents", async () => {
    const pasteSpy = vi
      .spyOn(h.app, "pasteFromClipboard")
      .mockImplementation(async () => {});
    readSystemClipboardMock.mockResolvedValueOnce({ "text/plain": "hello" });

    const result = await actionPaste.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );

    expect(result).toEqual({ captureUpdate: CaptureUpdateAction.EVENTUALLY });
    expect(pasteSpy).toHaveBeenCalledTimes(1);
    const event = pasteSpy.mock.calls[0][0] as ClipboardEvent;
    expect(event.clipboardData?.getData("text/plain")).toBe("hello");
  });

  it.each(["AbortError", "NotAllowedError"])(
    "silently aborts on %s",
    async (name) => {
      readSystemClipboardMock.mockRejectedValueOnce(namedError(name));

      const result = await actionPaste.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toBe(false);
    },
  );

  it("reports a read failure for other clipboard errors", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    readSystemClipboardMock.mockRejectedValueOnce(namedError("SecurityError"));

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
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("reports a parse failure when pasting throws", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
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
      appState: { errorMessage: "Couldn't paste." },
    });
    consoleError.mockRestore();
  });
});

describe("actionCut", () => {
  it("copies and deletes the selection", async () => {
    const { container } = createScene();
    API.setSelectedElements([container]);

    API.executeAction(actionCut);

    await waitFor(() => expect(copyToClipboardMock).toHaveBeenCalledTimes(1));
    expect(
      copyToClipboardMock.mock.calls[0][0].map((el) => el.id).sort(),
    ).toEqual(["container", "label"]);
    expect(h.app.scene.getElement("container")!.isDeleted).toBe(true);
    expect(h.app.scene.getElement("label")!.isDeleted).toBe(true);
    expect(h.app.scene.getElement("text")!.isDeleted).toBe(false);
  });

  it("is bound to Ctrl+X", async () => {
    const { text } = createScene();
    API.setSelectedElements([text]);

    Keyboard.withModifierKeys({ ctrl: true }, () => {
      Keyboard.keyPress("x");
    });

    await waitFor(() =>
      expect(h.app.scene.getElement("text")!.isDeleted).toBe(true),
    );
    expect(
      actionCut.keyTest!(
        { ctrlKey: false, key: "x" } as KeyboardEvent,
        h.state,
        h.elements,
        h.app,
      ),
    ).toBe(false);
  });
});

describe("actionCopyAsSvg / actionCopyAsPng", () => {
  it("are enabled only when the scene has elements", () => {
    expect(actionCopyAsSvg.predicate!([])).toBe(false);
    expect(actionCopyAsPng.predicate!([])).toBe(false);

    createScene();
    expect(actionCopyAsSvg.predicate!(h.elements)).toBe(true);
    expect(actionCopyAsPng.predicate!(h.elements)).toBe(true);
  });

  it("exports the canvas as SVG and reports the selection", async () => {
    const { text } = createScene();
    API.setSelectedElements([text]);

    const result = await actionCopyAsSvg.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );

    expect(exportCanvasMock).toHaveBeenCalledTimes(1);
    const [type, exported] = exportCanvasMock.mock.calls[0];
    expect(type).toBe("clipboard-svg");
    expect(exported.map((el) => el.id)).toEqual(["text"]);
    expect((result as any).appState.toast.message).toBe(
      "Copied selection to clipboard as SVG\n(Light mode)",
    );
  });

  it("exports the whole canvas as PNG in dark mode", async () => {
    createScene();
    API.setSelectedElements([]);

    const result = await actionCopyAsPng.perform(
      h.app.scene.getElementsIncludingDeleted(),
      { ...h.state, exportWithDarkMode: true },
      null,
      h.app,
    );

    const [type, exported, exportedAppState] = exportCanvasMock.mock.calls[0];
    expect(type).toBe("clipboard");
    expect(exported).toHaveLength(5);
    expect(exportedAppState.exportWithDarkMode).toBe(true);
    expect((result as any).appState.toast.message).toBe(
      "Copied canvas to clipboard as PNG\n(Dark mode)",
    );
  });

  it.each([
    ["SVG", actionCopyAsSvg],
    ["PNG", actionCopyAsPng],
  ])("reports %s export failures", async (_, action) => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    createScene();
    exportCanvasMock.mockRejectedValueOnce(new Error("export failed"));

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

  it.each([
    ["SVG", actionCopyAsSvg],
    ["PNG", actionCopyAsPng],
  ])("skip %s export without a canvas", async (_, action) => {
    createScene();
    const app = Object.assign(Object.create(h.app), {
      canvas: null,
    }) as AppClassProperties;

    const result = await action.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      app,
    );

    expect(result).toEqual({ captureUpdate: CaptureUpdateAction.EVENTUALLY });
    expect(exportCanvasMock).not.toHaveBeenCalled();
  });

  it("binds PNG copy to Shift+Alt+C", () => {
    expect(
      actionCopyAsPng.keyTest!({
        code: "KeyC",
        altKey: true,
        shiftKey: true,
      } as KeyboardEvent),
    ).toBe(true);
    expect(
      actionCopyAsPng.keyTest!({
        code: "KeyC",
        altKey: true,
        shiftKey: false,
      } as KeyboardEvent),
    ).toBe(false);
  });
});

describe("copyText", () => {
  it("is enabled only when the selection contains text", () => {
    const { child, container, text } = createScene();

    API.setSelectedElements([child]);
    expect(copyText.predicate!(h.elements, h.state, {}, h.app)).toBe(false);

    API.setSelectedElements([container]);
    expect(copyText.predicate!(h.elements, h.state, {}, h.app)).toBe(true);

    API.setSelectedElements([text]);
    expect(copyText.predicate!(h.elements, h.state, {}, h.app)).toBe(true);
  });

  it("copies the text of all selected text elements", () => {
    const { container, text } = createScene();
    API.setSelectedElements([container, text]);

    const result = copyText.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );

    expect(result).toEqual({ captureUpdate: CaptureUpdateAction.EVENTUALLY });
    expect(copyTextMock).toHaveBeenCalledTimes(1);
    expect(
      (copyTextMock.mock.calls[0][0] as string).split("\n\n").sort(),
    ).toEqual(["free", "label"]);
  });
});
