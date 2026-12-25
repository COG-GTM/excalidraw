import React from "react";
import { vi } from "vitest";

import { KEYS, THEME } from "@excalidraw/common";
import { CaptureUpdateAction } from "@excalidraw/element";

import { exportCanvas, loadFromJSON, saveAsJSON } from "../data";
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
import type { AppState, ExcalidrawProps } from "../types";

vi.mock("../data", async (importOriginal) => {
  const module = await importOriginal<typeof import("../data")>();
  return {
    ...module,
    saveAsJSON: vi.fn(),
    loadFromJSON: vi.fn(),
    exportCanvas: vi.fn(),
  };
});

vi.mock("../data/resave", () => ({
  resaveAsImageWithScene: vi.fn(),
}));

const { h } = window;

const saveAsJSONMock = vi.mocked(saveAsJSON);
const loadFromJSONMock = vi.mocked(loadFromJSON);
const resaveMock = vi.mocked(resaveAsImageWithScene);
const exportCanvasMock = vi.mocked(exportCanvas);

const fileHandle = (name: string) => ({ name } as FileSystemFileHandle);

const namedError = (name: string, message = name) => {
  const error = new Error(message);
  error.name = name;
  return error;
};

const silenceConsole = () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  return () => {
    error.mockRestore();
    warn.mockRestore();
  };
};

const renderWithProps = async (props: Partial<ExcalidrawProps> = {}) => {
  await render(<Excalidraw handleKeyboardGlobally={true} {...props} />);
};

const run = <T extends Action>(action: T, value: unknown) =>
  act(() => {
    h.app.actionManager.executeAction(action, "ui", value as any);
  });

const keyEvent = (key: string, opts: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", { key, ...opts });

describe("actionExport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveAsJSONMock.mockImplementation(async ({ data, filename }) => {
      await data;
      return { fileHandle: fileHandle(`${filename}.excalidraw`) };
    });
  });

  describe("export settings", () => {
    beforeEach(async () => {
      await renderWithProps();
    });

    it("updates project name, scale, background and embed scene", () => {
      run(actionChangeProjectName, "plan");
      expect(h.state.name).toBe("plan");

      run(actionChangeExportScale, 3);
      expect(h.state.exportScale).toBe(3);

      run(actionChangeExportBackground, false);
      expect(h.state.exportBackground).toBe(false);

      run(actionChangeExportEmbedScene, true);
      expect(h.state.exportEmbedScene).toBe(true);
    });

    it("exportWithDarkMode sets the session export theme override", () => {
      run(actionExportWithDarkMode, true);
      expect(h.state.exportWithDarkMode).toBe(true);
      expect(h.app.sessionExportThemeOverride).toBe(THEME.DARK);

      run(actionExportWithDarkMode, false);
      expect(h.state.exportWithDarkMode).toBe(false);
      expect(h.app.sessionExportThemeOverride).toBe(THEME.LIGHT);
    });
  });

  describe("saveToActiveFile", () => {
    it("is enabled only with an active file handle outside view mode", async () => {
      await renderWithProps();
      const predicate = (appState: Partial<AppState>) =>
        actionSaveToActiveFile.predicate!(
          h.elements,
          { ...h.state, ...appState },
          h.app.props,
          h.app,
        );

      expect(predicate({ fileHandle: null })).toBe(false);
      expect(predicate({ fileHandle: fileHandle("a.excalidraw") })).toBe(true);
      expect(
        predicate({
          fileHandle: fileHandle("a.excalidraw"),
          viewModeEnabled: true,
        }),
      ).toBe(false);
    });

    it("is disabled when the host hides the save action", async () => {
      await renderWithProps({
        UIOptions: { canvasActions: { saveToActiveFile: false } },
      });
      expect(
        actionSaveToActiveFile.predicate!(
          h.elements,
          { ...h.state, fileHandle: fileHandle("a.excalidraw") },
          h.app.props,
          h.app,
        ),
      ).toBe(false);
    });

    it("matches Ctrl+S but not Ctrl+Shift+S", () => {
      expect(
        actionSaveToActiveFile.keyTest!(keyEvent(KEYS.S, { ctrlKey: true })),
      ).toBe(true);
      expect(
        actionSaveToActiveFile.keyTest!(
          keyEvent(KEYS.S, { ctrlKey: true, shiftKey: true }),
        ),
      ).toBe(false);
    });

    it("saves to the existing JSON file handle and names it in the toast", async () => {
      await renderWithProps();
      const rect = API.createElement({ type: "rectangle" });
      API.setElements([rect]);
      const previous = fileHandle("drawing.excalidraw");
      saveAsJSONMock.mockResolvedValueOnce({ fileHandle: previous });

      const result = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        { ...h.state, fileHandle: previous },
        null,
        h.app,
      );

      expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
      const args = saveAsJSONMock.mock.calls[0][0];
      expect(args.fileHandle).toBe(previous);
      expect(args.filename).toBe(h.app.getName());
      const data = (await args.data) as JSONExportData;
      expect(data.elements).toEqual(h.elements);
      expect(data.files).toBe(h.app.files);
      expect(resaveMock).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        captureUpdate: CaptureUpdateAction.NEVER,
        appState: {
          fileHandle: previous,
          toast: {
            message: t("toast.fileSavedToFilename").replace(
              "{filename}",
              `"drawing.excalidraw"`,
            ),
            duration: 1500,
          },
        },
      });
    });

    it("shows a generic toast when there was no previous file handle", async () => {
      await renderWithProps();

      const result = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        { ...h.state, fileHandle: null },
        null,
        h.app,
      );

      expect((result as any).appState.toast.message).toBe(t("toast.fileSaved"));
    });

    it("re-saves into image file handles with the scene embedded", async () => {
      await renderWithProps();
      const pngHandle = fileHandle("drawing.png");
      resaveMock.mockResolvedValueOnce({ fileHandle: pngHandle });

      const result = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        { ...h.state, fileHandle: pngHandle },
        null,
        h.app,
      );

      expect(saveAsJSONMock).not.toHaveBeenCalled();
      expect(resaveMock).toHaveBeenCalledWith(
        expect.any(Promise),
        pngHandle,
        h.app.getName(),
      );
      expect((result as any).appState.fileHandle).toBe(pngHandle);
    });

    it("re-saves image file handles with the editable scene embedded even when embedding is off", async () => {
      const { resaveAsImageWithScene: realResave } = await vi.importActual<
        typeof import("../data/resave")
      >("../data/resave");
      await renderWithProps();
      const rect = API.createElement({ type: "rectangle", id: "rect" });
      API.setElements([rect]);
      const pngHandle = fileHandle("drawing.png");
      resaveMock.mockImplementationOnce(realResave);

      const result = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        { ...h.state, fileHandle: pngHandle, exportEmbedScene: false },
        null,
        h.app,
      );

      expect(exportCanvasMock).toHaveBeenCalledTimes(1);
      const [type, elements, appState, , opts] = exportCanvasMock.mock.calls[0];
      expect(type).toBe("png");
      expect(elements.map((el) => el.id)).toEqual(["rect"]);
      expect(appState.exportEmbedScene).toBe(true);
      expect(opts).toEqual(
        expect.objectContaining({
          fileHandle: pngHandle,
          name: h.app.getName(),
        }),
      );
      expect((result as any).appState.fileHandle).toBe(pngHandle);
    });

    it.each([
      ["AbortError", "warn"],
      ["Error", "error"],
    ] as const)(
      "clears the toast and logs via console.%s on %s",
      async (name, level) => {
        await renderWithProps();
        const spy = vi.spyOn(console, level).mockImplementation(() => {});
        saveAsJSONMock.mockRejectedValueOnce(namedError(name));

        const result = await actionSaveToActiveFile.perform(
          h.app.scene.getElementsIncludingDeleted(),
          { ...h.state, fileHandle: fileHandle("a.excalidraw") },
          null,
          h.app,
        );

        expect(result).toEqual({
          captureUpdate: CaptureUpdateAction.NEVER,
          appState: { toast: null },
        });
        expect(spy).toHaveBeenCalledWith(expect.objectContaining({ name }));
        spy.mockRestore();
      },
    );

    it("ignores a second save while one is in progress", async () => {
      await renderWithProps();
      let resolveSave!: () => void;
      saveAsJSONMock.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSave = () => resolve({ fileHandle: null as any });
          }),
      );
      const appState = { ...h.state, fileHandle: fileHandle("a.excalidraw") };

      const first = actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        appState,
        null,
        h.app,
      );
      const second = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        appState,
        null,
        h.app,
      );
      expect(second).toBe(false);

      resolveSave();
      await first;

      // lock is released after the first save finishes
      const third = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        appState,
        null,
        h.app,
      );
      expect(third).not.toBe(false);
      expect(saveAsJSONMock).toHaveBeenCalledTimes(2);
    });
  });

  describe("onExport host hook", () => {
    it("awaits a promise returned by onExport and shows a progress toast", async () => {
      let resolveExport!: () => void;
      const onExport = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveExport = resolve;
          }),
      );
      await renderWithProps({ onExport });
      const rect = API.createElement({ type: "rectangle" });
      API.setElements([rect]);

      let settled = false;
      const pending = Promise.resolve(
        actionSaveFileToDisk.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        ),
      ).finally(() => {
        settled = true;
      });

      await vi.waitFor(() => expect(onExport).toHaveBeenCalledTimes(1));
      const [type, data, options] = (onExport.mock.calls[0] as any[]) ?? [];
      expect(type).toBe("json");
      expect(data.elements).toEqual(h.elements);
      expect(options.signal).toBeInstanceOf(AbortSignal);
      await vi.waitFor(() =>
        expect(h.state.toast?.message).toBe(t("progressDialog.defaultMessage")),
      );
      expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
      // the save is still waiting on the host's onExport promise
      await new Promise((r) => setTimeout(r, 0));
      expect(settled).toBe(false);

      resolveExport();
      const result = await pending;
      expect((result as any).appState.toast.message).toBe(t("toast.fileSaved"));
    });

    it("consumes async generator progress updates until done", async () => {
      const seen: string[] = [];
      async function* onExport() {
        yield { type: "progress" as const, message: "step 1", progress: 0.5 };
        seen.push("after-progress");
        yield { type: "done" as const } as any;
        seen.push("after-done");
      }
      await renderWithProps({ onExport: onExport as any });
      const setAppStateSpy = vi.spyOn(h.app, "setAppState");

      const result = await actionSaveFileToDisk.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(seen).toEqual(["after-progress"]);
      const progressToast = setAppStateSpy.mock.calls
        .map(([state]: any[]) => state?.toast?.message)
        .find((message) => typeof message === "object" && message !== null);
      expect(progressToast.props.children[0]).toBe("step 1");
      expect(progressToast.props.children[1].props.progress).toBe(0.5);
      expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
      expect((result as any).appState.fileHandle).toBeTruthy();
    });

    it("finishes saving when the async generator returns without a done message", async () => {
      const seen: string[] = [];
      async function* onExport() {
        yield { type: "progress" as const, message: "step 1", progress: 0.5 };
        seen.push("finished");
      }
      await renderWithProps({ onExport });

      const result = await actionSaveFileToDisk.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(seen).toEqual(["finished"]);
      expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
      expect((result as any).appState.toast.message).toBe(t("toast.fileSaved"));
    });

    it("still saves when onExport throws", async () => {
      const restore = silenceConsole();
      const onExport = vi.fn(() => {
        throw new Error("host failure");
      });
      await renderWithProps({ onExport });

      const result = await actionSaveFileToDisk.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(console.error).toHaveBeenCalledWith(
        "Error during props.onExport() handling",
        expect.objectContaining({ message: "host failure" }),
      );
      expect((result as any).appState.toast.message).toBe(t("toast.fileSaved"));
      restore();
    });

    it("aborts the onExport signal when saving fails", async () => {
      const restore = silenceConsole();
      let signal: AbortSignal | undefined;
      const onExport = vi.fn(
        (_type, _data, opts: { signal: AbortSignal }) =>
          new Promise<void>((_resolve, reject) => {
            signal = opts.signal;
            opts.signal.addEventListener("abort", () =>
              reject(namedError("AbortError")),
            );
          }),
      );
      await renderWithProps({ onExport: onExport as any });
      saveAsJSONMock.mockRejectedValueOnce(namedError("AbortError"));

      const result = await actionSaveFileToDisk.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(signal?.aborted).toBe(true);
      await vi.waitFor(() =>
        expect(console.warn).toHaveBeenCalledWith(
          "onExport() aborted by host app (signal aborted: true)",
        ),
      );
      expect(result).toEqual({
        captureUpdate: CaptureUpdateAction.NEVER,
        appState: { toast: null },
      });
      restore();
    });
  });

  describe("saveFileToDisk", () => {
    beforeEach(async () => {
      await renderWithProps();
    });

    it("matches Ctrl+Shift+S and is available in view mode", () => {
      expect(actionSaveFileToDisk.viewMode).toBe(true);
      expect(
        actionSaveFileToDisk.keyTest!(
          keyEvent("S", { ctrlKey: true, shiftKey: true }),
        ),
      ).toBe(true);
      expect(
        actionSaveFileToDisk.keyTest!(keyEvent(KEYS.S, { ctrlKey: true })),
      ).toBe(false);
    });

    it("always saves as a new file and closes the dialog", async () => {
      const result = await actionSaveFileToDisk.perform(
        h.app.scene.getElementsIncludingDeleted(),
        { ...h.state, fileHandle: fileHandle("old.excalidraw") },
        null,
        h.app,
      );

      expect(saveAsJSONMock.mock.calls[0][0].fileHandle).toBe(null);
      expect(result).toMatchObject({
        captureUpdate: CaptureUpdateAction.NEVER,
        appState: {
          openDialog: null,
          fileHandle: { name: `${h.app.getName()}.excalidraw` },
          toast: { message: t("toast.fileSaved"), duration: 3000 },
        },
      });
    });

    it("clears the toast on failure", async () => {
      const restore = silenceConsole();
      saveAsJSONMock.mockRejectedValueOnce(new Error("disk full"));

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
      expect(console.error).toHaveBeenCalledWith(
        expect.objectContaining({ message: "disk full" }),
      );
      restore();
    });
  });

  describe("loadScene", () => {
    beforeEach(async () => {
      await renderWithProps();
    });

    it("is enabled outside view mode and matches Ctrl+O", () => {
      expect(
        actionLoadScene.predicate!(h.elements, h.state, h.app.props, h.app),
      ).toBe(true);
      expect(
        actionLoadScene.predicate!(
          h.elements,
          { ...h.state, viewModeEnabled: true },
          h.app.props,
          h.app,
        ),
      ).toBe(false);
      expect(
        actionLoadScene.keyTest!(keyEvent(KEYS.O, { ctrlKey: true })),
      ).toBe(true);
    });

    it("returns the loaded scene", async () => {
      const loaded = API.createElement({ type: "ellipse", id: "loaded" });
      const loadedAppState = { ...h.state, name: "loaded scene" };
      loadFromJSONMock.mockResolvedValueOnce({
        elements: [loaded],
        appState: loadedAppState,
        files: {},
      } as any);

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

    it("returns false when the user cancels the file picker", async () => {
      const restore = silenceConsole();
      loadFromJSONMock.mockRejectedValueOnce(namedError("AbortError"));

      const result = await actionLoadScene.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toBe(false);
      restore();
    });

    it("keeps the current scene and shows an error on failure", async () => {
      const existing = API.createElement({ type: "rectangle", id: "existing" });
      API.setElements([existing]);
      loadFromJSONMock.mockRejectedValueOnce(new Error("invalid file"));
      const appState = h.state;

      const result = await actionLoadScene.perform(
        h.app.scene.getElementsIncludingDeleted(),
        appState,
        null,
        h.app,
      );

      expect((result as any).elements.map((el: any) => el.id)).toEqual([
        "existing",
      ]);
      expect(result).toEqual({
        elements: h.elements,
        appState: { ...appState, errorMessage: "invalid file" },
        files: h.app.files,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });
  });
});
