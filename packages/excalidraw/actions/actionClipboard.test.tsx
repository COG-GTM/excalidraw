import { CODES, KEYS } from "@excalidraw/common";
import { CaptureUpdateAction } from "@excalidraw/element";

import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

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

import type { AppClassProperties } from "../types";

const mocks = vi.hoisted(() => ({ isFirefox: false }));

vi.mock("@excalidraw/common", async (importOriginal) => {
  const module = await importOriginal<typeof import("@excalidraw/common")>();
  const { mockThrottleRAF } = await import("../tests/helpers/mocks");
  return {
    ...module,
    get isFirefox() {
      return mocks.isFirefox;
    },
    throttleRAF: mockThrottleRAF,
  };
});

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
  return { ...module, exportCanvas: vi.fn() };
});

const { h } = window;

const copyToClipboardMock = vi.mocked(copyToClipboard);
const copyTextMock = vi.mocked(copyTextToSystemClipboard);
const readSystemClipboardMock = vi.mocked(readSystemClipboard);
const exportCanvasMock = vi.mocked(exportCanvas);

const getById = (id: string) =>
  h.elements.find((el) => el.id === id)! as NonDeletedExcalidrawElement;

const keyEvent = (init: KeyboardEventInit) =>
  new KeyboardEvent("keydown", init) as unknown as React.KeyboardEvent;

const namedError = (name: string, message = name) =>
  Object.assign(new Error(message), { name });

const seedContainerInFrame = () => {
  const frame = API.createElement({ type: "frame", id: "frame", width: 500 });
  const container = API.createElement({
    id: "container",
    x: 10,
    frameId: "frame",
    boundElements: [{ id: "label", type: "text" }],
  });
  const label = API.createElement({
    type: "text",
    id: "label",
    text: "label",
    containerId: "container",
    frameId: "frame",
  });
  const other = API.createElement({ id: "other", x: 800 });
  API.setElements([container, label, other, frame]);
  return { frame, container, label, other };
};

describe("actionClipboard", () => {
  beforeEach(async () => {
    mocks.isFirefox = false;
    copyToClipboardMock.mockReset().mockResolvedValue(undefined);
    copyTextMock.mockReset().mockResolvedValue(undefined);
    readSystemClipboardMock.mockReset();
    exportCanvasMock.mockReset().mockResolvedValue(undefined);
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  describe("actionCopy", () => {
    it("copies selected elements with bound text and frame children", async () => {
      const { frame } = seedContainerInFrame();
      API.setSelectedElements([frame]);
      const event = { type: "copy" } as unknown as ClipboardEvent;

      const result = await actionCopy.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        event,
        h.app,
      );

      expect(copyToClipboardMock).toHaveBeenCalledTimes(1);
      const [copied, files, passedEvent] = copyToClipboardMock.mock.calls[0];
      expect(copied.map((el) => el.id).sort()).toEqual(
        ["container", "frame", "label"].sort(),
      );
      expect(files).toBe(h.app.files);
      expect(passedEvent).toBe(event);
      expect(result).toEqual({
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });

    it("includes the bound label when copying a container", async () => {
      const { container } = seedContainerInFrame();
      API.setSelectedElements([container]);

      await actionCopy.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      const [copied] = copyToClipboardMock.mock.calls[0];
      expect(copied.map((el) => el.id)).toEqual(["container", "label"]);
    });

    it("surfaces clipboard errors as errorMessage", async () => {
      seedContainerInFrame();
      API.setSelectedElements([getById("other")]);
      copyToClipboardMock.mockRejectedValueOnce(new Error("write blocked"));

      const result = await actionCopy.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
        appState: { errorMessage: "write blocked" },
      });
    });
  });

  describe("actionPaste", () => {
    it("forwards clipboard contents to app.pasteFromClipboard", async () => {
      readSystemClipboardMock.mockResolvedValue({ "text/plain": "hello" });
      const pasteSpy = vi
        .spyOn(h.app, "pasteFromClipboard")
        .mockResolvedValue(undefined);

      const result = await actionPaste.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(pasteSpy).toHaveBeenCalledTimes(1);
      const pasteEvent = pasteSpy.mock.calls[0][0] as ClipboardEvent;
      expect(pasteEvent.clipboardData?.getData("text/plain")).toBe("hello");
      expect(result).toEqual({ captureUpdate: CaptureUpdateAction.EVENTUALLY });
    });

    it.each(["AbortError", "NotAllowedError"])(
      "silently aborts on %s",
      async (name) => {
        readSystemClipboardMock.mockRejectedValue(namedError(name));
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

    it("reports read failures with a browser-specific message", async () => {
      readSystemClipboardMock.mockRejectedValue(namedError("TypeError"));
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
        appState: { errorMessage: t("errors.asyncPasteFailedOnRead") },
      });

      mocks.isFirefox = true;
      const firefoxResult = await actionPaste.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );
      expect(firefoxResult).toMatchObject({
        appState: { errorMessage: t("hints.firefox_clipboard_write") },
      });
      expect(consoleError).toHaveBeenCalledWith(
        "actionPaste TypeError: TypeError",
      );
      consoleError.mockRestore();
    });

    it("reports errors thrown synchronously by pasteFromClipboard", async () => {
      readSystemClipboardMock.mockResolvedValue({ "text/plain": "x" });
      vi.spyOn(h.app, "pasteFromClipboard").mockImplementation(() => {
        throw new Error("bad data");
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
        appState: { errorMessage: t("errors.asyncPasteFailedOnParse") },
      });
      consoleError.mockRestore();
    });
  });

  describe("actionCut", () => {
    it("copies then deletes the selection", () => {
      const { other } = seedContainerInFrame();
      API.setSelectedElements([other]);

      API.executeAction(actionCut);

      expect(copyToClipboardMock).toHaveBeenCalledTimes(1);
      expect(copyToClipboardMock.mock.calls[0][0].map((el) => el.id)).toEqual([
        "other",
      ]);
      expect(getById("other").isDeleted).toBe(true);
      expect(getById("container").isDeleted).toBe(false);
    });

    it("is bound to Ctrl+X", () => {
      expect(
        actionCut.keyTest!(
          keyEvent({ ctrlKey: true, key: KEYS.X }),
          h.state,
          h.elements,
          h.app,
        ),
      ).toBe(true);
      expect(
        actionCut.keyTest!(
          keyEvent({ key: KEYS.X }),
          h.state,
          h.elements,
          h.app,
        ),
      ).toBe(false);
    });
  });

  describe.each([
    {
      action: actionCopyAsPng,
      type: "clipboard",
      toastKey: "toast.copyToClipboardAsPng",
    },
    {
      action: actionCopyAsSvg,
      type: "clipboard-svg",
      toastKey: "toast.copyToClipboardAsSvg",
    },
  ] as const)("$action.name", ({ action, type, toastKey }) => {
    it("is enabled only when the scene has elements", () => {
      expect(action.predicate!([])).toBe(false);
      seedContainerInFrame();
      expect(action.predicate!(h.elements)).toBe(true);
    });

    it("exports the selection and reports it in a toast", async () => {
      const { other } = seedContainerInFrame();
      API.setSelectedElements([other]);

      const result = await action.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(exportCanvasMock).toHaveBeenCalledTimes(1);
      const [exportType, exported, , files, opts] =
        exportCanvasMock.mock.calls[0];
      expect(exportType).toBe(type);
      expect(exported.map((el) => el.id)).toEqual(["other"]);
      expect(files).toBe(h.app.files);
      expect(opts.name).toBe(h.app.getName());
      expect(result && result.appState?.toast?.message).toBe(
        t(toastKey, {
          exportSelection: t("toast.selection"),
          exportColorScheme: t("buttons.lightMode"),
        }),
      );
    });

    it("mentions the canvas and dark mode when exporting everything", async () => {
      seedContainerInFrame();
      API.setSelectedElements([]);

      const result = await action.perform(
        h.app.scene.getElementsIncludingDeleted(),
        { ...h.state, exportWithDarkMode: true },
        null,
        h.app,
      );

      expect(exportCanvasMock.mock.calls[0][1]).toHaveLength(4);
      expect(exportCanvasMock.mock.calls[0][2].exportWithDarkMode).toBe(true);
      expect(result && result.appState?.toast?.message).toBe(
        t(toastKey, {
          exportSelection: t("toast.canvas"),
          exportColorScheme: t("buttons.darkMode"),
        }),
      );
    });

    it("surfaces export errors as errorMessage", async () => {
      seedContainerInFrame();
      exportCanvasMock.mockRejectedValueOnce(new Error("export failed"));
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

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

    it("does nothing without a canvas", async () => {
      seedContainerInFrame();
      const app = Object.assign(Object.create(h.app), {
        canvas: null,
      }) as AppClassProperties;

      const result = await action.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        app,
      );

      expect(exportCanvasMock).not.toHaveBeenCalled();
      expect(result).toEqual({ captureUpdate: CaptureUpdateAction.EVENTUALLY });
    });
  });

  it("actionCopyAsPng is bound to Shift+Alt+C", () => {
    expect(
      actionCopyAsPng.keyTest!(
        keyEvent({ altKey: true, shiftKey: true, code: CODES.C }),
      ),
    ).toBe(true);
    expect(
      actionCopyAsPng.keyTest!(keyEvent({ altKey: true, code: CODES.C })),
    ).toBe(false);
  });

  describe("copyText", () => {
    it("is enabled only when the selection includes text", () => {
      const { container, other } = seedContainerInFrame();
      const predicate = () =>
        copyText.predicate!(h.elements, h.state, h.app.props, h.app);

      API.setSelectedElements([other]);
      expect(predicate()).toBe(false);

      API.setSelectedElements([container]);
      expect(predicate()).toBe(true);
    });

    it("copies the text of the selected elements", () => {
      const { container } = seedContainerInFrame();
      API.setSelectedElements([container]);

      const result = copyText.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(copyTextMock).toHaveBeenCalledWith("label");
      expect(result).toEqual({ captureUpdate: CaptureUpdateAction.EVENTUALLY });
    });

    it("throws a translated error when copying fails synchronously", () => {
      const { container } = seedContainerInFrame();
      API.setSelectedElements([container]);
      copyTextMock.mockImplementationOnce(() => {
        throw new Error("nope");
      });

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
