import { vi } from "vitest";

import { KEYS, THEME } from "@excalidraw/common";

import type { OrderedExcalidrawElement } from "@excalidraw/element/types";

import { Toast } from "../components/Toast";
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

import type { JSONExportData } from "../data/json";

import type { Action } from "./types";
import type { ExcalidrawProps } from "../types";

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

const { h } = window;

const saveAsJSONMock = vi.mocked(saveAsJSON);
const loadFromJSONMock = vi.mocked(loadFromJSON);
const resaveMock = vi.mocked(resaveAsImageWithScene);

const fileHandle = (name: string) => ({ name } as FileSystemFileHandle);

const abortError = () =>
  Object.assign(new Error("aborted"), { name: "AbortError" });

const executeWithValue = (action: Action, value: unknown) => {
  act(() => {
    h.app.actionManager.executeAction(action, "api", value);
  });
};

const perform = async (action: Action) => {
  let result: unknown;
  await act(async () => {
    result = await action.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );
  });
  return result as any;
};

let savedData: JSONExportData | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  savedData = null;
  saveAsJSONMock.mockImplementation(async ({ data }) => {
    savedData = await data;
    return { fileHandle: fileHandle("saved.excalidraw") };
  });
});

const renderEditor = async (props: ExcalidrawProps = {}) => {
  await render(<Excalidraw {...props} />);
  API.setElements([API.createElement({ type: "rectangle", id: "rect" })]);
};

describe("export appState setters", () => {
  beforeEach(async () => {
    await renderEditor();
  });

  it("updates the project name and export options", () => {
    executeWithValue(actionChangeProjectName, "My drawing");
    executeWithValue(actionChangeExportScale, 3);
    executeWithValue(actionChangeExportBackground, false);
    executeWithValue(actionChangeExportEmbedScene, true);

    expect(h.state.name).toBe("My drawing");
    expect(h.state.exportScale).toBe(3);
    expect(h.state.exportBackground).toBe(false);
    expect(h.state.exportEmbedScene).toBe(true);
  });

  it("sets the session export theme override for light mode", () => {
    executeWithValue(actionExportWithDarkMode, false);

    expect(h.state.exportWithDarkMode).toBe(false);
    expect(h.app.sessionExportThemeOverride).toBe(THEME.LIGHT);
  });
});

describe("saveToActiveFile", () => {
  beforeEach(async () => {
    await renderEditor();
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

    act(() => h.setState({ fileHandle: fileHandle("scene.excalidraw") }));
    expect(predicate()).toBe(true);

    act(() => h.setState({ viewModeEnabled: true }));
    expect(predicate()).toBe(false);
  });

  it("maps Ctrl+S but not Ctrl+Shift+S", () => {
    expect(
      actionSaveToActiveFile.keyTest!(
        new KeyboardEvent("keydown", { key: KEYS.S, ctrlKey: true }),
      ),
    ).toBe(true);
    expect(
      actionSaveToActiveFile.keyTest!(
        new KeyboardEvent("keydown", {
          key: KEYS.S,
          ctrlKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(false);
  });

  it("saves JSON to the active file handle and names it in the toast", async () => {
    const handle = fileHandle("scene.excalidraw");
    act(() => h.setState({ fileHandle: handle }));

    const result = await perform(actionSaveToActiveFile);

    expect(saveAsJSONMock).toHaveBeenCalledWith(
      expect.objectContaining({
        filename: h.app.getName(),
        fileHandle: handle,
      }),
    );
    expect(resaveMock).not.toHaveBeenCalled();
    expect(savedData!.elements.map((el) => el.id)).toEqual(["rect"]);
    expect(savedData!.files).toBe(h.app.files);
    expect(result).toEqual({
      captureUpdate: "NEVER",
      appState: {
        fileHandle: fileHandle("saved.excalidraw"),
        toast: { message: 'Saved to "saved.excalidraw"', duration: 1500 },
      },
    });
  });

  it("shows a generic toast when there was no previous file handle", async () => {
    const result = await perform(actionSaveToActiveFile);

    expect(result.appState.toast.message).toBe("File saved.");
  });

  it("re-saves image file handles with the embedded scene", async () => {
    const handle = fileHandle("scene.png");
    act(() => h.setState({ fileHandle: handle }));
    resaveMock.mockResolvedValueOnce({ fileHandle: handle });

    const result = await perform(actionSaveToActiveFile);

    expect(saveAsJSONMock).not.toHaveBeenCalled();
    expect(resaveMock).toHaveBeenCalledWith(
      expect.any(Promise),
      handle,
      h.app.getName(),
    );
    expect(result.appState.fileHandle).toBe(handle);
  });

  it("clears the toast and warns when the user aborts the save", async () => {
    saveAsJSONMock.mockRejectedValueOnce(abortError());
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await perform(actionSaveToActiveFile);

    expect(result).toEqual({
      captureUpdate: "NEVER",
      appState: { toast: null },
    });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("logs non-abort save errors", async () => {
    const error = new Error("disk full");
    saveAsJSONMock.mockRejectedValueOnce(error);
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const result = await perform(actionSaveToActiveFile);

    expect(result.appState).toEqual({ toast: null });
    expect(consoleError).toHaveBeenCalledWith(error);
    consoleError.mockRestore();
  });

  it("ignores a second save while one is in progress", async () => {
    let finishSave!: () => void;
    saveAsJSONMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishSave = () =>
            resolve({ fileHandle: fileHandle("saved.excalidraw") });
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
    expect(second).toBe(false);

    finishSave();
    expect(await first).toMatchObject({ captureUpdate: "NEVER" });

    // a new save is possible once the previous one has finished
    expect(await perform(actionSaveToActiveFile)).not.toBe(false);
  });
});

describe("saveToActiveFile with props.onExport", () => {
  it("passes the scene to onExport before saving", async () => {
    const onExport = vi.fn();
    await renderEditor({ onExport });

    await perform(actionSaveToActiveFile);

    expect(onExport).toHaveBeenCalledWith(
      "json",
      expect.objectContaining({ elements: h.elements, files: h.app.files }),
      { signal: expect.any(AbortSignal) },
    );
    expect(savedData!.elements).toBe(h.elements);
  });

  it("shows a progress toast and waits for a pending onExport promise before saving", async () => {
    let resolveExport!: () => void;
    const onExport = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveExport = resolve;
        }),
    );
    await renderEditor({ onExport });
    const setAppState = vi.spyOn(h.app, "setAppState");

    const pending = actionSaveToActiveFile.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );
    await vi.waitFor(() => expect(onExport).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(setAppState).toHaveBeenCalledWith({
      toast: { message: "Preparing to save...", duration: Infinity },
    });
    expect(savedData).toBe(null);

    await act(async () => {
      resolveExport();
      await pending;
    });

    expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
    expect(savedData!.elements).toBe(h.elements);
  });

  it("consumes onExport progress updates from an async generator", async () => {
    const onExport = vi.fn(async function* () {
      yield { type: "progress" as const, message: "Uploading", progress: 0.5 };
      yield { type: "progress" as const, message: "Almost there" };
    });
    await renderEditor({ onExport });
    const setAppState = vi.spyOn(h.app, "setAppState");

    await perform(actionSaveToActiveFile);

    const toasts = setAppState.mock.calls.map(
      ([state]) => (state as { toast: any }).toast,
    );
    expect(toasts).toHaveLength(2);
    expect(toasts[0].duration).toBe(Infinity);
    const [progressText, progressBar] = toasts[0].message.props.children;
    expect(progressText).toBe("Uploading");
    expect(progressBar.type).toBe(Toast.ProgressBar);
    expect(progressBar.props.progress).toBe(0.5);
    expect(toasts[1]).toEqual({ message: "Almost there", duration: Infinity });
    expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
  });

  it("stops reading the generator once it reports done", async () => {
    const afterDone = vi.fn();
    const onExport = vi.fn(async function* () {
      yield { type: "done" as const };
      afterDone();
    });
    await renderEditor({ onExport: onExport as ExcalidrawProps["onExport"] });

    await perform(actionSaveToActiveFile);

    expect(afterDone).not.toHaveBeenCalled();
    expect(saveAsJSONMock).toHaveBeenCalledTimes(1);
  });

  it("still saves the original data when onExport throws", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const onExport = vi
      .fn()
      .mockRejectedValueOnce(new Error("host failed"))
      .mockRejectedValueOnce(abortError());
    await renderEditor({ onExport });

    await perform(actionSaveToActiveFile);
    expect(consoleError).toHaveBeenCalledWith(
      "Error during props.onExport() handling",
      new Error("host failed"),
    );
    expect(savedData!.elements.map((el) => el.id)).toEqual(["rect"]);

    await perform(actionSaveToActiveFile);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("onExport() aborted by host app"),
    );
    expect(saveAsJSONMock).toHaveBeenCalledTimes(2);

    consoleError.mockRestore();
    warn.mockRestore();
  });
});

describe("saveFileToDisk", () => {
  beforeEach(async () => {
    await renderEditor();
  });

  it("maps Ctrl+Shift+S", () => {
    expect(
      actionSaveFileToDisk.keyTest!(
        new KeyboardEvent("keydown", {
          key: "S",
          ctrlKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(true);
    expect(
      actionSaveFileToDisk.keyTest!(
        new KeyboardEvent("keydown", { key: KEYS.S, ctrlKey: true }),
      ),
    ).toBe(false);
  });

  it("always asks for a new file and closes the dialog", async () => {
    act(() => h.setState({ fileHandle: fileHandle("old.excalidraw") }));

    const result = await perform(actionSaveFileToDisk);

    expect(saveAsJSONMock).toHaveBeenCalledWith(
      expect.objectContaining({ fileHandle: null, filename: h.app.getName() }),
    );
    expect(result).toEqual({
      captureUpdate: "NEVER",
      appState: {
        openDialog: null,
        fileHandle: fileHandle("saved.excalidraw"),
        toast: { message: "File saved.", duration: 3000 },
      },
    });
  });

  it("clears the toast when saving fails", async () => {
    saveAsJSONMock.mockRejectedValueOnce(abortError());
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await perform(actionSaveFileToDisk);

    expect(result).toEqual({
      captureUpdate: "NEVER",
      appState: { toast: null },
    });
    warn.mockRestore();
  });
});

describe("loadScene", () => {
  beforeEach(async () => {
    await renderEditor();
  });

  it("is enabled outside view mode and mapped to Ctrl+O", () => {
    expect(
      actionLoadScene.predicate!(h.elements, h.state, h.app.props, h.app),
    ).toBe(true);
    act(() => h.setState({ viewModeEnabled: true }));
    expect(
      actionLoadScene.predicate!(h.elements, h.state, h.app.props, h.app),
    ).toBe(false);

    expect(
      actionLoadScene.keyTest!(
        new KeyboardEvent("keydown", { key: KEYS.O, ctrlKey: true }),
      ),
    ).toBe(true);
  });

  it("replaces the scene with the loaded file", async () => {
    const loaded = API.createElement({ type: "ellipse", id: "loaded" });
    const loadedAppState = { ...h.state, name: "loaded" };
    loadFromJSONMock.mockResolvedValueOnce({
      elements: [loaded as OrderedExcalidrawElement],
      appState: loadedAppState,
      files: {},
    });

    const result = await perform(actionLoadScene);

    expect(loadFromJSONMock).toHaveBeenCalledWith(h.state, h.elements);
    expect(result).toEqual({
      elements: [loaded],
      appState: loadedAppState,
      files: {},
      captureUpdate: "IMMEDIATELY",
    });
  });

  it("returns false when the user cancels the file picker", async () => {
    loadFromJSONMock.mockRejectedValueOnce(abortError());
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(await perform(actionLoadScene)).toBe(false);
    warn.mockRestore();
  });

  it("keeps the scene and shows an error when loading fails", async () => {
    loadFromJSONMock.mockRejectedValueOnce(new Error("invalid file"));

    const result = await perform(actionLoadScene);

    expect(result).toMatchObject({
      elements: h.elements,
      appState: { errorMessage: "invalid file" },
      files: h.app.files,
      captureUpdate: "EVENTUALLY",
    });
  });
});
