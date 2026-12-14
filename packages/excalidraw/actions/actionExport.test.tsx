import { vi } from "vitest";

import { KEYS, THEME } from "@excalidraw/common";

import { CaptureUpdateAction } from "@excalidraw/element";

import { loadFromJSON, saveAsJSON } from "../data/index";
import { resaveAsImageWithScene } from "../data/resave";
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

import type { ExcalidrawProps } from "../types";
import type { Action } from "./types";

vi.mock("../data/index", async (importOriginal) => {
  const module = await importOriginal<typeof import("../data/index")>();
  return {
    ...module,
    saveAsJSON: vi.fn(),
    loadFromJSON: vi.fn(),
  };
});

vi.mock("../data/resave", () => ({
  resaveAsImageWithScene: vi.fn(),
}));

const saveAsJSONMock = vi.mocked(saveAsJSON);
const loadFromJSONMock = vi.mocked(loadFromJSON);
const resaveMock = vi.mocked(resaveAsImageWithScene);

const { h } = window;

describe("actionExport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveAsJSONMock.mockImplementation(async ({ data }) => {
      await data;
      return {
        fileHandle: { name: "saved.excalidraw" } as FileSystemFileHandle,
      };
    });
  });

  describe("export settings", () => {
    beforeEach(async () => {
      await render(<Excalidraw />);
    });

    it("updates project name and export options from the passed value", () => {
      for (const [action, value] of [
        [actionChangeProjectName, "My scene"],
        [actionChangeExportScale, 3],
        [actionChangeExportBackground, false],
        [actionChangeExportEmbedScene, true],
      ] as const) {
        act(() => {
          h.app.actionManager.executeAction(action as Action, "api", value);
        });
      }

      expect(h.state.name).toBe("My scene");
      expect(h.state.exportScale).toBe(3);
      expect(h.state.exportBackground).toBe(false);
      expect(h.state.exportEmbedScene).toBe(true);
      expect(h.app.getName()).toBe("My scene");
    });

    it("exportWithDarkMode sets the session theme override", () => {
      const dark = actionExportWithDarkMode.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        true,
        h.app,
      );
      expect(h.app.sessionExportThemeOverride).toBe(THEME.DARK);
      expect(dark).toMatchObject({
        appState: { exportWithDarkMode: true },
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });

      const light = actionExportWithDarkMode.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        false,
        h.app,
      );
      expect(h.app.sessionExportThemeOverride).toBe(THEME.LIGHT);
      expect(light).toMatchObject({ appState: { exportWithDarkMode: false } });
    });
  });

  describe("keyTest", () => {
    it("maps Ctrl+S, Ctrl+Shift+S and Ctrl+O", () => {
      expect(
        actionSaveToActiveFile.keyTest!({
          key: KEYS.S,
          ctrlKey: true,
          shiftKey: false,
        } as KeyboardEvent),
      ).toBe(true);
      expect(
        actionSaveToActiveFile.keyTest!({
          key: KEYS.S,
          ctrlKey: true,
          shiftKey: true,
        } as KeyboardEvent),
      ).toBe(false);
      expect(
        actionSaveFileToDisk.keyTest!({
          key: "S",
          ctrlKey: true,
          shiftKey: true,
        } as KeyboardEvent),
      ).toBe(true);
      expect(
        actionSaveFileToDisk.keyTest!({
          key: "s",
          ctrlKey: true,
          shiftKey: false,
        } as KeyboardEvent),
      ).toBe(false);
      expect(
        actionLoadScene.keyTest!({
          key: KEYS.O,
          ctrlKey: true,
        } as KeyboardEvent),
      ).toBe(true);
      expect(
        actionLoadScene.keyTest!({
          key: KEYS.O,
          ctrlKey: false,
        } as KeyboardEvent),
      ).toBe(false);
    });
  });

  describe("saveToActiveFile", () => {
    it("predicate requires a file handle, the canvas action and edit mode", async () => {
      await render(<Excalidraw />);

      expect(
        actionSaveToActiveFile.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);

      API.setAppState({
        fileHandle: { name: "scene.excalidraw" } as FileSystemFileHandle,
      });
      expect(
        actionSaveToActiveFile.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(true);

      API.setAppState({ viewModeEnabled: true });
      expect(
        actionSaveToActiveFile.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);
    });

    it("predicate is false when saveToActiveFile canvas action is disabled", async () => {
      await render(
        <Excalidraw
          UIOptions={{ canvasActions: { saveToActiveFile: false } }}
        />,
      );
      API.setAppState({
        fileHandle: { name: "scene.excalidraw" } as FileSystemFileHandle,
      });

      expect(
        actionSaveToActiveFile.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);
    });

    it("saves the scene as JSON to the current file handle", async () => {
      await render(<Excalidraw />);
      const rect = API.createElement({ type: "rectangle" });
      API.setElements([rect]);
      const handle = { name: "scene.excalidraw" } as FileSystemFileHandle;
      API.setAppState({ fileHandle: handle, name: "scene" });

      const result = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
      const args = saveAsJSONMock.mock.calls[0][0];
      expect(args.filename).toBe("scene");
      expect(args.fileHandle).toBe(handle);
      const data = await args.data;
      expect(data.elements.map((el) => el.id)).toEqual([rect.id]);
      expect(data.files).toBe(h.app.files);
      expect(resaveMock).not.toHaveBeenCalled();
      expect(result).toEqual({
        captureUpdate: CaptureUpdateAction.NEVER,
        appState: {
          fileHandle: { name: "saved.excalidraw" } as FileSystemFileHandle,
          toast: { message: 'Saved to "saved.excalidraw"', duration: 1500 },
        },
      });
    });

    it("shows a generic toast when there was no previous file handle", async () => {
      await render(<Excalidraw />);

      const result = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(saveAsJSONMock.mock.calls[0][0].fileHandle).toBe(null);
      expect(result).toMatchObject({
        appState: { toast: { message: "File saved.", duration: 1500 } },
      });
    });

    it("resaves PNG/SVG file handles as images with the scene embedded", async () => {
      await render(<Excalidraw />);
      const handle = { name: "scene.png" } as FileSystemFileHandle;
      API.setAppState({ fileHandle: handle, name: "scene" });
      resaveMock.mockImplementation(async (data) => {
        await data;
        return { fileHandle: handle };
      });

      const result = await actionSaveToActiveFile.perform(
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
      expect(result).toMatchObject({
        appState: { toast: { message: 'Saved to "scene.png"' } },
      });
    });

    it("ignores a second save while one is in progress", async () => {
      await render(<Excalidraw />);
      let finishSave!: () => void;
      saveAsJSONMock.mockImplementationOnce(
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
      const second = await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );
      const third = await actionSaveFileToDisk.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      try {
        expect(second).toBe(false);
        expect(third).toBe(false);
        expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
      } finally {
        finishSave();
        await first;
      }

      await actionSaveToActiveFile.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );
      expect(saveAsJSONMock).toHaveBeenCalledTimes(2);
    });

    it.each([
      ["AbortError", "warn"],
      ["Error", "error"],
    ] as const)(
      "clears the toast on %s and logs via console.%s",
      async (name, method) => {
        await render(<Excalidraw />);
        saveAsJSONMock.mockRejectedValueOnce(
          Object.assign(new Error(name), { name }),
        );
        const spy = vi.spyOn(console, method).mockImplementation(() => {});

        const result = await actionSaveToActiveFile.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        );

        expect(spy).toHaveBeenCalled();
        expect(result).toEqual({
          captureUpdate: CaptureUpdateAction.NEVER,
          appState: { toast: null },
        });
        spy.mockRestore();
      },
    );
  });

  describe("onExport host hook", () => {
    const renderWithOnExport = async (
      onExport: NonNullable<ExcalidrawProps["onExport"]>,
    ) => {
      await render(<Excalidraw onExport={onExport} />);
      return vi.spyOn(h.app, "setAppState");
    };

    it("renders progress toasts from an async generator and stops at done", async () => {
      let resumedAfterDone = false;
      const onExport = vi.fn(async function* () {
        yield {
          type: "progress" as const,
          message: "Uploading",
          progress: 0.5,
        };
        yield { type: "done" as const };
        resumedAfterDone = true;
        yield { type: "progress" as const, message: "Too late", progress: 1 };
      });
      const setAppStateSpy = await renderWithOnExport(
        onExport as NonNullable<ExcalidrawProps["onExport"]>,
      );

      await act(async () => {
        await actionSaveFileToDisk.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        );
      });

      expect(onExport).toHaveBeenCalledWith(
        "json",
        expect.objectContaining({ files: h.app.files }),
        { signal: expect.any(AbortSignal) },
      );
      const toasts = setAppStateSpy.mock.calls.map(
        ([state]) => (state as any).toast,
      );
      expect(toasts).toHaveLength(1);
      expect(toasts[0].duration).toBe(Infinity);
      const [message, progressBar] = toasts[0].message.props.children;
      expect(message).toBe("Uploading");
      expect(progressBar.props.progress).toBe(0.5);
      expect(resumedAfterDone).toBe(false);
      expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
    });

    it("shows the default progress toast and holds the saved data until a returned promise resolves", async () => {
      let resolveExport!: () => void;
      const setAppStateSpy = await renderWithOnExport(
        () =>
          new Promise<void>((resolve) => {
            resolveExport = resolve;
          }),
      );

      await act(async () => {
        const save = actionSaveFileToDisk.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        );
        await new Promise((resolve) => setTimeout(resolve, 0));
        const data = saveAsJSONMock.mock.calls[0][0].data;
        const pending = Symbol("pending");
        expect(await Promise.race([data, Promise.resolve(pending)])).toBe(
          pending,
        );
        resolveExport();
        await expect(data).resolves.toMatchObject({
          elements: expect.any(Array),
        });
        await save;
      });

      expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
      expect(setAppStateSpy).toHaveBeenCalledWith({
        toast: { message: "Preparing to save...", duration: Infinity },
      });
    });

    it("still saves when onExport throws", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      await renderWithOnExport(() => {
        throw new Error("host failed");
      });

      await act(async () => {
        await actionSaveFileToDisk.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        );
      });
      expect(errorSpy).toHaveBeenCalledWith(
        "Error during props.onExport() handling",
        expect.any(Error),
      );
      expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
      const data = await saveAsJSONMock.mock.calls[0][0].data;
      expect(data.files).toBe(h.app.files);

      errorSpy.mockRestore();
      warnSpy.mockRestore();
    });

    it("treats an AbortError from onExport as a warning and still saves", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      await renderWithOnExport(() =>
        Promise.reject(
          Object.assign(new Error("AbortError"), { name: "AbortError" }),
        ),
      );

      await act(async () => {
        await actionSaveFileToDisk.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        );
      });

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining("onExport() aborted by host app"),
      );
      expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
      warnSpy.mockRestore();
    });
  });

  describe("saveFileToDisk", () => {
    beforeEach(async () => {
      await render(<Excalidraw />);
    });

    it("always asks for a new file and stores the returned handle", async () => {
      API.setAppState({
        fileHandle: { name: "old.excalidraw" } as FileSystemFileHandle,
        name: "drawing",
      });

      const result = await actionSaveFileToDisk.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(saveAsJSONMock.mock.calls[0][0]).toMatchObject({
        filename: "drawing",
        fileHandle: null,
      });
      expect(result).toEqual({
        captureUpdate: CaptureUpdateAction.NEVER,
        appState: {
          openDialog: null,
          fileHandle: { name: "saved.excalidraw" } as FileSystemFileHandle,
          toast: { message: "File saved.", duration: 3000 },
        },
      });
    });

    it.each([
      ["AbortError", "warn"],
      ["Error", "error"],
    ] as const)(
      "clears the toast on %s and logs via console.%s",
      async (name, method) => {
        saveAsJSONMock.mockRejectedValueOnce(
          Object.assign(new Error(name), { name }),
        );
        const spy = vi.spyOn(console, method).mockImplementation(() => {});

        const result = await actionSaveFileToDisk.perform(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          null,
          h.app,
        );

        expect(spy).toHaveBeenCalled();
        expect(result).toEqual({
          captureUpdate: CaptureUpdateAction.NEVER,
          appState: { toast: null },
        });
        spy.mockRestore();
      },
    );
  });

  describe("loadScene", () => {
    it("predicate respects the canvas action and view mode", async () => {
      await render(<Excalidraw />);

      expect(
        actionLoadScene.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(true);
      API.setAppState({ viewModeEnabled: true });
      expect(
        actionLoadScene.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);
    });

    it("predicate is false when loadScene canvas action is disabled", async () => {
      await render(
        <Excalidraw UIOptions={{ canvasActions: { loadScene: false } }} />,
      );

      expect(
        actionLoadScene.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);
    });

    it("replaces the scene with the loaded file", async () => {
      await render(<Excalidraw />);
      const loaded = API.createElement({ type: "ellipse" });
      const loadedAppState = { ...h.state, name: "loaded" };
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
      await render(<Excalidraw />);
      loadFromJSONMock.mockRejectedValueOnce(
        Object.assign(new Error("AbortError"), { name: "AbortError" }),
      );
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      const result = await actionLoadScene.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toBe(false);
      expect(warnSpy).toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it("surfaces other load errors as errorMessage and keeps the scene", async () => {
      await render(<Excalidraw />);
      const rect = API.createElement({ type: "rectangle" });
      API.setElements([rect]);
      loadFromJSONMock.mockRejectedValueOnce(new Error("invalid file"));

      const result = await actionLoadScene.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        elements: h.elements,
        appState: { errorMessage: "invalid file" },
        files: h.app.files,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });
  });
});
