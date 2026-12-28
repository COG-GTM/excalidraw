import { KEYS, THEME } from "@excalidraw/common";
import { CaptureUpdateAction } from "@excalidraw/element";

import { loadFromJSON, saveAsJSON } from "../data/json";
import { resaveAsImageWithScene } from "../data/resave";
import { t } from "../i18n";
import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { act, render } from "../tests/test-utils";

import {
  actionChangeExportBackground,
  actionChangeExportEmbedScene,
  actionChangeExportScale,
  actionChangeProjectName,
  actionExportWithDarkMode,
  actionLoadScene,
  actionSaveFileToDisk,
  actionSaveToActiveFile,
} from "./actionExport";

import type { JSONExportData } from "../data/json";
import type { Action } from "./types";
import type { ExcalidrawProps } from "../types";

vi.mock("../data/json", async (importOriginal) => {
  const module = await importOriginal<typeof import("../data/json")>();
  return { ...module, saveAsJSON: vi.fn(), loadFromJSON: vi.fn() };
});

vi.mock("../data/resave", () => ({ resaveAsImageWithScene: vi.fn() }));

const { h } = window;

const saveAsJSONMock = vi.mocked(saveAsJSON);
const loadFromJSONMock = vi.mocked(loadFromJSON);
const resaveMock = vi.mocked(resaveAsImageWithScene);

const fileHandle = (name: string) => ({ name } as FileSystemFileHandle);

const namedError = (name: string, message = name) =>
  Object.assign(new Error(message), { name });

const keyEvent = (init: KeyboardEventInit) =>
  new KeyboardEvent("keydown", init) as unknown as React.KeyboardEvent;

const executeWithValue = (action: Action, value: unknown) =>
  act(() => {
    h.app.actionManager.executeAction(action, "api", value);
  });

const seedScene = () => {
  const rect = API.createElement({ id: "rect" });
  API.setElements([rect]);
  return { rect };
};

const savedData = () =>
  saveAsJSONMock.mock.calls[0][0].data as Promise<JSONExportData>;

beforeEach(() => {
  saveAsJSONMock.mockReset();
  loadFromJSONMock.mockReset();
  resaveMock.mockReset();
});

describe("actionExport", () => {
  describe("export settings", () => {
    beforeEach(async () => {
      await render(<Excalidraw />);
    });

    it("updates project name, scale, background and embed-scene flags", () => {
      executeWithValue(actionChangeProjectName, "My drawing");
      executeWithValue(actionChangeExportScale, 3);
      executeWithValue(actionChangeExportBackground, false);
      executeWithValue(actionChangeExportEmbedScene, true);

      expect(h.state.name).toBe("My drawing");
      expect(h.app.getName()).toBe("My drawing");
      expect(h.state.exportScale).toBe(3);
      expect(h.state.exportBackground).toBe(false);
      expect(h.state.exportEmbedScene).toBe(true);
    });

    it("exportWithDarkMode sets the session export theme override", () => {
      executeWithValue(actionExportWithDarkMode, true);
      expect(h.state.exportWithDarkMode).toBe(true);
      expect(h.app.sessionExportThemeOverride).toBe(THEME.DARK);

      executeWithValue(actionExportWithDarkMode, false);
      expect(h.state.exportWithDarkMode).toBe(false);
      expect(h.app.sessionExportThemeOverride).toBe(THEME.LIGHT);
    });
  });

  describe("actionSaveToActiveFile", () => {
    beforeEach(async () => {
      await render(<Excalidraw />);
    });

    it("is enabled only with a file handle outside view mode", () => {
      const predicate = () =>
        actionSaveToActiveFile.predicate!(
          h.elements,
          h.state,
          h.app.props,
          h.app,
        );

      expect(predicate()).toBe(false);

      API.setAppState({ fileHandle: fileHandle("scene.excalidraw") });
      expect(predicate()).toBe(true);

      API.setAppState({ viewModeEnabled: true });
      expect(predicate()).toBe(false);
    });

    it("saves JSON to the active file handle and reports the filename", async () => {
      const { rect } = seedScene();
      const handle = fileHandle("scene.excalidraw");
      API.setAppState({ fileHandle: handle, name: "scene" });
      saveAsJSONMock.mockResolvedValue({ fileHandle: handle });

      const result = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(saveAsJSONMock).toHaveBeenCalledWith(
        expect.objectContaining({ filename: "scene", fileHandle: handle }),
      );
      const data = await savedData();
      expect(data.elements.map((el) => el.id)).toEqual([rect.id]);
      expect(data.files).toBe(h.app.files);
      expect(resaveMock).not.toHaveBeenCalled();
      expect(result).toEqual({
        captureUpdate: CaptureUpdateAction.NEVER,
        appState: {
          fileHandle: handle,
          toast: { message: 'Saved to "scene.excalidraw"', duration: 1500 },
        },
      });
    });

    it("re-saves into an image when the active handle is a PNG", async () => {
      seedScene();
      const handle = fileHandle("scene.png");
      API.setAppState({ fileHandle: handle, name: "scene" });
      resaveMock.mockResolvedValue({ fileHandle: handle });

      await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(saveAsJSONMock).not.toHaveBeenCalled();
      expect(resaveMock).toHaveBeenCalledWith(
        expect.any(Promise),
        handle,
        "scene",
      );
    });

    it("shows a generic toast when there was no previous handle", async () => {
      saveAsJSONMock.mockResolvedValue({
        fileHandle: fileHandle("new.excalidraw"),
      });

      const result = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result && result.appState?.toast?.message).toBe(
        t("toast.fileSaved"),
      );
    });

    it("clears the toast and logs on failure", async () => {
      API.setAppState({ fileHandle: fileHandle("scene.excalidraw") });
      const consoleWarn = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {});
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      saveAsJSONMock.mockRejectedValueOnce(namedError("AbortError"));
      const aborted = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );
      saveAsJSONMock.mockRejectedValueOnce(new Error("disk full"));
      const failed = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      const expected = {
        captureUpdate: CaptureUpdateAction.NEVER,
        appState: { toast: null },
      };
      expect(aborted).toEqual(expected);
      expect(failed).toEqual(expected);
      expect(consoleWarn).toHaveBeenCalledTimes(1);
      expect(consoleError).toHaveBeenCalledTimes(1);
      consoleWarn.mockRestore();
      consoleError.mockRestore();
    });

    it("ignores a save requested while another save is in progress", async () => {
      API.setAppState({ fileHandle: fileHandle("scene.excalidraw") });
      let finishSave!: () => void;
      saveAsJSONMock.mockImplementation(
        () =>
          new Promise((resolve) => {
            finishSave = () => resolve({ fileHandle: null });
          }),
      );

      const first = actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );
      const second = await actionSaveFileToDisk.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );
      expect(second).toBe(false);
      expect(saveAsJSONMock).toHaveBeenCalledTimes(1);

      finishSave();
      await first;

      saveAsJSONMock.mockResolvedValue({ fileHandle: null });
      expect(
        await actionSaveFileToDisk.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        ),
      ).not.toBe(false);
    });
  });

  describe("host onExport hook", () => {
    const renderWithOnExport = async (
      onExport: ExcalidrawProps["onExport"],
    ) => {
      await render(<Excalidraw onExport={onExport} />);
      seedScene();
      API.setAppState({ fileHandle: fileHandle("scene.excalidraw") });
      saveAsJSONMock.mockImplementation(async ({ data }) => {
        await data;
        return { fileHandle: fileHandle("scene.excalidraw") };
      });
    };

    it("awaits a promise-returning onExport and shows a progress toast", async () => {
      let resolveExport!: () => void;
      const onExport = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveExport = resolve;
          }),
      );
      await renderWithOnExport(onExport);

      const pending = actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );
      let settled = false;
      pending.then(() => {
        settled = true;
      });

      expect(onExport).toHaveBeenCalledWith(
        "json",
        expect.objectContaining({ elements: h.elements, files: h.app.files }),
        { signal: expect.any(AbortSignal) },
      );
      await act(async () => {});
      expect(h.state.toast).toMatchObject({
        message: t("progressDialog.defaultMessage"),
        duration: Infinity,
      });
      expect(settled).toBe(false);

      resolveExport();
      const result = await pending;
      expect(result && result.appState?.toast?.message).toBe(
        'Saved to "scene.excalidraw"',
      );
    });

    it("renders progress yielded by an async generator", async () => {
      const onExport = vi.fn(async function* () {
        yield {
          type: "progress" as const,
          message: "Uploading",
          progress: 0.5,
        };
        yield { type: "progress" as const, message: "Almost" };
      });
      await renderWithOnExport(onExport);
      const setAppState = vi.spyOn(h.app, "setAppState");

      await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      const toasts = setAppState.mock.calls.map(
        ([state]) => (state as { toast: unknown }).toast,
      );
      expect(onExport).toHaveBeenCalledTimes(1);
      expect(toasts).toHaveLength(2);
      expect(toasts[0]).toMatchObject({ duration: Infinity });
      const [label, progressBar] = (
        toasts[0] as {
          message: React.ReactElement<{
            children: [string, React.ReactElement<{ progress: number }>];
          }>;
        }
      ).message.props.children;
      expect(label).toBe("Uploading");
      expect(progressBar.props.progress).toBe(0.5);
      expect(toasts[1]).toEqual({ message: "Almost", duration: Infinity });
      expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
      setAppState.mockRestore();
    });

    it("stops consuming the generator after a done message", async () => {
      const afterDone = vi.fn();
      const onExport = vi.fn(async function* () {
        yield { type: "done" as const };
        afterDone();
      } as unknown as NonNullable<ExcalidrawProps["onExport"]>);
      await renderWithOnExport(onExport);

      await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(afterDone).not.toHaveBeenCalled();
      expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
    });

    it("still saves the original data when onExport throws", async () => {
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const consoleWarn = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {});
      const onExport = vi
        .fn()
        .mockRejectedValueOnce(new Error("host failed"))
        .mockRejectedValueOnce(namedError("AbortError"));
      await renderWithOnExport(onExport);

      const failed = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );
      const aborted = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(saveAsJSONMock).toHaveBeenCalledTimes(2);
      expect((await savedData()).elements).toHaveLength(1);
      expect(failed && failed.appState?.fileHandle).toBeTruthy();
      expect(aborted && aborted.appState?.fileHandle).toBeTruthy();
      expect(consoleError).toHaveBeenCalledWith(
        "Error during props.onExport() handling",
        expect.any(Error),
      );
      expect(consoleWarn).toHaveBeenCalledTimes(1);
      consoleError.mockRestore();
      consoleWarn.mockRestore();
    });
  });

  describe("actionSaveFileToDisk", () => {
    beforeEach(async () => {
      await render(<Excalidraw />);
    });

    it("always asks for a new file and closes the dialog", async () => {
      seedScene();
      API.setAppState({
        fileHandle: fileHandle("old.excalidraw"),
        name: "drawing",
      });
      const newHandle = fileHandle("drawing.excalidraw");
      saveAsJSONMock.mockResolvedValue({ fileHandle: newHandle });

      const result = await actionSaveFileToDisk.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(saveAsJSONMock).toHaveBeenCalledWith(
        expect.objectContaining({ filename: "drawing", fileHandle: null }),
      );
      expect(result).toEqual({
        captureUpdate: CaptureUpdateAction.NEVER,
        appState: {
          openDialog: null,
          fileHandle: newHandle,
          toast: { message: t("toast.fileSaved"), duration: 3000 },
        },
      });
    });

    it("clears the toast when saving fails", async () => {
      const consoleWarn = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {});
      saveAsJSONMock.mockRejectedValueOnce(namedError("AbortError"));

      const result = await actionSaveFileToDisk.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toEqual({
        captureUpdate: CaptureUpdateAction.NEVER,
        appState: { toast: null },
      });
      expect(consoleWarn).toHaveBeenCalledTimes(1);
      consoleWarn.mockRestore();
    });
  });

  describe("actionLoadScene", () => {
    beforeEach(async () => {
      await render(<Excalidraw />);
    });

    it("is disabled in view mode", () => {
      const predicate = () =>
        actionLoadScene.predicate!(h.elements, h.state, h.app.props, h.app);

      expect(predicate()).toBe(true);
      API.setAppState({ viewModeEnabled: true });
      expect(predicate()).toBe(false);
    });

    it("replaces the scene with the loaded file", async () => {
      const loaded = API.createElement({ id: "loaded" });
      const loadedAppState = { ...h.state, name: "loaded" };
      loadFromJSONMock.mockResolvedValue({
        elements: [loaded],
        appState: loadedAppState,
        files: {},
      } as unknown as Awaited<ReturnType<typeof loadFromJSON>>);

      const result = await actionLoadScene.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(loadFromJSONMock).toHaveBeenCalledWith(h.state, h.elements);
      expect(result).toEqual({
        elements: [loaded],
        appState: loadedAppState,
        files: {},
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    });

    it("returns false when the file picker is cancelled", async () => {
      const consoleWarn = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {});
      loadFromJSONMock.mockRejectedValue(namedError("AbortError"));

      expect(
        await actionLoadScene.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        ),
      ).toBe(false);
      consoleWarn.mockRestore();
    });

    it("keeps the current scene and shows the error on failure", async () => {
      const { rect } = seedScene();
      loadFromJSONMock.mockRejectedValue(new Error("invalid file"));

      const result = await actionLoadScene.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        elements: [rect],
        appState: { errorMessage: "invalid file" },
        files: h.app.files,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });
  });

  describe("keyboard shortcuts", () => {
    beforeEach(async () => {
      await render(<Excalidraw />);
    });

    it("maps Ctrl+S, Ctrl+Shift+S and Ctrl+O", () => {
      const ctrlS = keyEvent({ ctrlKey: true, key: KEYS.S });
      const ctrlShiftS = keyEvent({
        ctrlKey: true,
        shiftKey: true,
        key: KEYS.S.toUpperCase(),
      });
      const ctrlO = keyEvent({ ctrlKey: true, key: KEYS.O });

      expect(actionSaveToActiveFile.keyTest!(ctrlS)).toBe(true);
      expect(actionSaveToActiveFile.keyTest!(ctrlShiftS)).toBe(false);
      expect(actionSaveFileToDisk.keyTest!(ctrlShiftS)).toBe(true);
      expect(actionSaveFileToDisk.keyTest!(ctrlS)).toBe(false);
      expect(actionLoadScene.keyTest!(ctrlO)).toBe(true);
      expect(actionLoadScene.keyTest!(keyEvent({ key: KEYS.O }))).toBe(false);
    });
  });
});
