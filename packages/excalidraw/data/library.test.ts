import { validateLibraryUrl } from "./library";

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
      validateLibraryUrl("ftp://excalidraw.com", ["excalidraw.com"]),
    ).toThrow();

    // regex metacharacters in allowed hostname/pathname must be matched literally
    expect(() =>
      validateLibraryUrl("https://excalidrawacom", ["excalidraw.com"]),
    ).toThrow();
    expect(() =>
      validateLibraryUrl("https://excalidraw-com", ["excalidraw.com"]),
    ).toThrow();
    expect(() =>
      validateLibraryUrl("https://excalidraw.com/specificXpath", [
        "excalidraw.com/specific.path",
      ]),
    ).toThrow();

    // credentials and unexpected ports must be rejected
    expect(() =>
      validateLibraryUrl("https://user:pass@excalidraw.com/path", [
        "excalidraw.com",
      ]),
    ).toThrow();
    expect(() =>
      validateLibraryUrl("https://excalidraw.com:8443/path", [
        "excalidraw.com",
      ]),
    ).toThrow();
    expect(
      validateLibraryUrl("https://excalidraw.com:443/path", ["excalidraw.com"]),
    ).toBe(true);

    // path traversal must be rejected
    expect(() =>
      validateLibraryUrl(
        "https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/../../attacker/repo/evil.excalidrawlib",
        ["raw.githubusercontent.com/excalidraw/excalidraw-libraries"],
      ),
    ).toThrow();
    expect(() =>
      validateLibraryUrl(
        "https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/%2e%2e/%2e%2e/attacker/repo/evil.excalidrawlib",
        ["raw.githubusercontent.com/excalidraw/excalidraw-libraries"],
      ),
    ).toThrow();
    expect(
      validateLibraryUrl(
        "https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/main/libraries/foo/bar.excalidrawlib",
        ["raw.githubusercontent.com/excalidraw/excalidraw-libraries"],
      ),
    ).toBe(true);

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
  });
});
