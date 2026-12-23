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

    // ASCII control characters and backslashes must be rejected before URL parsing
    expect(() =>
      validateLibraryUrl(
        "https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/.\t./evil/lib.excalidrawlib",
      ),
    ).toThrow();
    expect(() =>
      validateLibraryUrl("https://excalidraw.com/lib\\..\\evil.excalidrawlib", [
        "excalidraw.com",
      ]),
    ).toThrow();

    // error messages must redact embedded credentials and query tokens
    expect(() =>
      validateLibraryUrl(
        "https://user:supersecret@excalidraw.com/lib.excalidrawlib?token=secret123",
        ["excalidraw.com"],
      ),
    ).toThrow(
      /^Invalid or disallowed library URL: "https:\/\/excalidraw\.com\/lib\.excalidrawlib"$/,
    );

    // custom validator still rejects non-http(s) protocols, and allows IPv6 literals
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
    expect(
      validateLibraryUrl("http://[::1]:8080/lib.excalidrawlib", () => true),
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

  it("fetches valid allowlisted library URLs with sanitized URL, omitted credentials, and redirect error", async () => {
    const blob = new Blob(["{}"], { type: "application/json" });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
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
      "https://libraries.excalidraw.com/libraries/foo;v=1/bar.excalidrawlib?download";
    window.history.replaceState(
      {},
      "",
      `/#addLibrary=${encodeURIComponent(validUrl)}&token=test-id`,
    );

    const { unmount } = renderHook(() => useHandleLibrary({ excalidrawAPI }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(validUrl, {
        credentials: "omit",
        redirect: "error",
      });
    });
    expect(updateScene).not.toHaveBeenCalled();
    unmount();
  });

  it("rejects non-ok HTTP responses when fetching a library URL", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      blob: vi.fn(),
    });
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

    const validUrl =
      "https://libraries.excalidraw.com/libraries/missing.excalidrawlib";
    window.history.replaceState(
      {},
      "",
      `/#addLibrary=${encodeURIComponent(validUrl)}&token=test-id`,
    );

    const { unmount } = renderHook(() => useHandleLibrary({ excalidrawAPI }));

    await waitFor(() => {
      expect(errors).toHaveLength(1);
    });
    expect(errors[0].message).toContain("Failed to fetch library: HTTP 404");
    unmount();
  });

  it("rejects control characters in addLibrary URL before toValidURL strips them", async () => {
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
    const excalidrawAPI = {
      id: "test-id",
      updateLibrary,
      updateScene: vi.fn(),
    } as unknown as ExcalidrawImperativeAPI;

    const tabUrl =
      "https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/.\t./evil/lib.excalidrawlib";
    window.history.replaceState(
      {},
      "",
      `/#addLibrary=${encodeURIComponent(tabUrl)}&token=test-id`,
    );

    const { unmount } = renderHook(() => useHandleLibrary({ excalidrawAPI }));

    await waitFor(() => {
      expect(errors).toHaveLength(1);
    });
    expect(errors[0].message).toBe("Invalid or disallowed library URL");
    expect(fetchMock).not.toHaveBeenCalled();
    unmount();
  });

  it("preserves percent-encoded semicolons and passes the exact fetched URL to custom validators", async () => {
    const blob = new Blob(["{}"], { type: "application/json" });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: vi.fn().mockResolvedValue(blob),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const updateLibrary = vi.fn(async ({ libraryItems }) => {
      await libraryItems;
    });
    const excalidrawAPI = {
      id: "test-id",
      updateLibrary,
      updateScene: vi.fn(),
    } as unknown as ExcalidrawImperativeAPI;

    const encodedUrl =
      "https://custom.example.com/libraries/foo%3Bbar.excalidrawlib";
    const validator = vi.fn((url: string) => !url.includes(";"));
    window.history.replaceState(
      {},
      "",
      `/#addLibrary=${encodeURIComponent(
        encodeURIComponent(encodedUrl),
      )}&token=test-id`,
    );

    const { unmount } = renderHook(() =>
      useHandleLibrary({ excalidrawAPI, validateLibraryUrl: validator }),
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(encodedUrl, {
        credentials: "omit",
        redirect: "error",
      });
    });
    expect(validator).toHaveBeenCalledWith(encodedUrl);
    unmount();
  });
});
