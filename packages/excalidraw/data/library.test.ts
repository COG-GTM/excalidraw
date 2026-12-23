import { renderHook, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import { useHandleLibrary, validateLibraryUrl } from "./library";

import type { ExcalidrawImperativeAPI } from "../types";

describe("validateLibraryUrl", () => {
  it("should validate hostname & pathname", () => {
    // valid hostnames
    // -------------------------------------------------------------------------
    expect(
      validateLibraryUrl("https://www.excalidraw.com", ["excalidraw.com"]),
    ).toBe(true);
    expect(
      validateLibraryUrl("https://excalidraw.com", ["excalidraw.com"]),
    ).toBe(true);
    expect(
      validateLibraryUrl("https://library.excalidraw.com", ["excalidraw.com"]),
    ).toBe(true);
    expect(
      validateLibraryUrl("https://library.excalidraw.com", [
        "library.excalidraw.com",
      ]),
    ).toBe(true);
    expect(
      validateLibraryUrl("https://excalidraw.com/", ["excalidraw.com/"]),
    ).toBe(true);
    expect(
      validateLibraryUrl("https://excalidraw.com", ["excalidraw.com/"]),
    ).toBe(true);
    expect(
      validateLibraryUrl("https://excalidraw.com/", ["excalidraw.com"]),
    ).toBe(true);

    // valid pathnames
    // -------------------------------------------------------------------------
    expect(
      validateLibraryUrl("https://excalidraw.com/path", ["excalidraw.com"]),
    ).toBe(true);
    expect(
      validateLibraryUrl("https://excalidraw.com/path/", ["excalidraw.com"]),
    ).toBe(true);
    expect(
      validateLibraryUrl("https://excalidraw.com/specific/path", [
        "excalidraw.com/specific/path",
      ]),
    ).toBe(true);
    expect(
      validateLibraryUrl("https://excalidraw.com/specific/path/", [
        "excalidraw.com/specific/path",
      ]),
    ).toBe(true);
    expect(
      validateLibraryUrl("https://excalidraw.com/specific/path", [
        "excalidraw.com/specific/path/",
      ]),
    ).toBe(true);
    expect(
      validateLibraryUrl("https://excalidraw.com/specific/path/other", [
        "excalidraw.com/specific/path",
      ]),
    ).toBe(true);

    // invalid hostnames
    // -------------------------------------------------------------------------
    expect(() =>
      validateLibraryUrl("https://xexcalidraw.com", ["excalidraw.com"]),
    ).toThrow();
    expect(() =>
      validateLibraryUrl("https://x-excalidraw.com", ["excalidraw.com"]),
    ).toThrow();
    expect(() =>
      validateLibraryUrl("https://excalidraw.comx", ["excalidraw.com"]),
    ).toThrow();
    expect(() =>
      validateLibraryUrl("https://excalidraw.comx", ["excalidraw.com"]),
    ).toThrow();
    expect(() =>
      validateLibraryUrl("https://excalidraw.com.mx", ["excalidraw.com"]),
    ).toThrow();
    // protocol must be https
    expect(() =>
      validateLibraryUrl("http://excalidraw.com", ["excalidraw.com"]),
    ).toThrow();
    expect(() =>
      validateLibraryUrl("http://excalidraw.com.mx", ["excalidraw.com"]),
    ).toThrow();
    expect(() =>
      validateLibraryUrl("ftp://excalidraw.com/lib", ["excalidraw.com"]),
    ).toThrow();
    expect(() =>
      // eslint-disable-next-line no-script-url
      validateLibraryUrl("javascript://excalidraw.com/%0aalert(1)", [
        "excalidraw.com",
      ]),
    ).toThrow();

    // regex metacharacters in allowed hostname must not match arbitrary chars
    expect(() =>
      validateLibraryUrl("https://excalidrawXcom", ["excalidraw.com"]),
    ).toThrow();
    expect(() =>
      validateLibraryUrl(
        "https://rawXgithubusercontentYcom/excalidraw/excalidraw-libraries/lib.excalidrawlib",
      ),
    ).toThrow();

    // credentials and non-matching ports must be rejected
    expect(() =>
      validateLibraryUrl("https://user:pass@excalidraw.com/lib.excalidrawlib", [
        "excalidraw.com",
      ]),
    ).toThrow();
    expect(() =>
      validateLibraryUrl("https://excalidraw.com:8443/lib.excalidrawlib", [
        "excalidraw.com",
      ]),
    ).toThrow();

    // invalid pathnames
    // -------------------------------------------------------------------------
    expect(() =>
      validateLibraryUrl("https://excalidraw.com/specific/other/path", [
        "excalidraw.com/specific/path",
      ]),
    ).toThrow();
    expect(() =>
      validateLibraryUrl("https://excalidraw.com/specific/paths", [
        "excalidraw.com/specific/path",
      ]),
    ).toThrow();
    expect(() =>
      validateLibraryUrl("https://excalidraw.com/specific/path-s", [
        "excalidraw.com/specific/path",
      ]),
    ).toThrow();
    expect(() =>
      validateLibraryUrl("https://excalidraw.com/some/specific/path", [
        "excalidraw.com/specific/path",
      ]),
    ).toThrow();

    // path traversal (raw and percent-encoded) must be rejected
    expect(() =>
      validateLibraryUrl(
        "https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/../../evil/repo/lib.excalidrawlib",
      ),
    ).toThrow();
    expect(() =>
      validateLibraryUrl(
        "https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/%2e%2e/%2e%2e/evil/repo/lib.excalidrawlib",
      ),
    ).toThrow();
    expect(() =>
      validateLibraryUrl(
        "https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/a%2fb/lib.excalidrawlib",
      ),
    ).toThrow();

    // custom validator still rejects non-http(s) protocols
    expect(() =>
      // eslint-disable-next-line no-script-url
      validateLibraryUrl("javascript:alert(1)", () => true),
    ).toThrow();
    expect(
      validateLibraryUrl(
        "https://custom.example.com/lib.excalidrawlib",
        () => true,
      ),
    ).toBe(true);
  });
});

describe("useHandleLibrary URL import", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    window.history.replaceState({}, "", "/");
  });

  it("blocks disallowed library URLs from location hash and query without calling fetch", async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const errors: Error[] = [];
    const updateLibrary = vi.fn(async ({ libraryItems }) => {
      try {
        await libraryItems;
      } catch (error) {
        errors.push(error as Error);
      }
    });
    const updateScene = vi.fn();
    const excalidrawAPI = {
      id: "test-id",
      updateLibrary,
      updateScene,
    } as unknown as ExcalidrawImperativeAPI;

    window.history.replaceState(
      {},
      "",
      `/#addLibrary=${encodeURIComponent(
        "https://excalidrawXcom/evil.excalidrawlib",
      )}&token=test-id`,
    );

    const { unmount } = renderHook(() => useHandleLibrary({ excalidrawAPI }));

    await waitFor(() => {
      expect(errors).toHaveLength(1);
    });
    expect(errors[0].message).toContain("Invalid or disallowed library URL");
    expect(fetchMock).not.toHaveBeenCalled();
    unmount();

    window.history.replaceState(
      {},
      "",
      `/?addLibrary=${encodeURIComponent(
        "http://excalidraw.com/lib.excalidrawlib",
      )}`,
    );

    const { unmount: unmountQuery } = renderHook(() =>
      useHandleLibrary({ excalidrawAPI }),
    );

    await waitFor(() => {
      expect(errors).toHaveLength(2);
    });
    expect(errors[1].message).toContain("Invalid or disallowed library URL");
    expect(fetchMock).not.toHaveBeenCalled();
    unmountQuery();
  });

  it("fetches valid allowlisted library URLs with sanitized URL and omitted credentials", async () => {
    const blob = new Blob(["{}"], { type: "application/json" });
    const fetchMock = vi.fn().mockResolvedValue({
      blob: vi.fn().mockResolvedValue(blob),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const updateLibrary = vi.fn(async ({ libraryItems }) => {
      await libraryItems;
    });
    const updateScene = vi.fn();
    const excalidrawAPI = {
      id: "test-id",
      updateLibrary,
      updateScene,
    } as unknown as ExcalidrawImperativeAPI;

    const validUrl =
      "https://libraries.excalidraw.com/libraries/foo/bar.excalidrawlib";
    window.history.replaceState(
      {},
      "",
      `/#addLibrary=${encodeURIComponent(validUrl)}&token=test-id`,
    );

    const { unmount } = renderHook(() => useHandleLibrary({ excalidrawAPI }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(validUrl, { credentials: "omit" });
    });
    expect(updateScene).not.toHaveBeenCalled();
    unmount();
  });
});
