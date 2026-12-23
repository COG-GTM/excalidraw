import {
  ALLOWED_EXTERNAL_SCENE_ORIGINS,
  resolveExternalSceneUrl,
} from "../data";

describe("resolveExternalSceneUrl", () => {
  it("accepts allowlisted HTTPS origins and preserves path and query params", () => {
    expect(
      resolveExternalSceneUrl(
        encodeURIComponent(
          "https://raw.githubusercontent.com/excalidraw/excalidraw/master/examples/scene.excalidraw",
        ),
      ),
    ).toBe(
      "https://raw.githubusercontent.com/excalidraw/excalidraw/master/examples/scene.excalidraw",
    );

    expect(
      resolveExternalSceneUrl(
        encodeURIComponent(
          "https://excalidraw.com/scenes/demo.excalidraw?v=1&lang=en",
        ),
      ),
    ).toBe("https://excalidraw.com/scenes/demo.excalidraw?v=1&lang=en");

    expect(
      resolveExternalSceneUrl(
        encodeURIComponent(
          "https://gist.githubusercontent.com/user/abc/raw/scene.excalidraw",
        ),
      ),
    ).toBe("https://gist.githubusercontent.com/user/abc/raw/scene.excalidraw");

    expect(
      resolveExternalSceneUrl(
        encodeURIComponent("HTTPS://EXCALIDRAW.COM:443/scenes/test.excalidraw"),
      ),
    ).toBe("https://excalidraw.com/scenes/test.excalidraw");

    expect(
      resolveExternalSceneUrl(
        encodeURIComponent(
          "https://excalidraw.com/scenes//demo/?download&q=hello+world&literal=a%2Bb",
        ),
      ),
    ).toBe(
      "https://excalidraw.com/scenes//demo/?download&q=hello+world&literal=a%2Bb",
    );

    expect(ALLOWED_EXTERNAL_SCENE_ORIGINS.length).toBeGreaterThan(0);
  });

  it("rejects non-allowlisted origins and spoofed hostnames", () => {
    const disallowed = [
      "https://evil.example/scene.excalidraw",
      "https://excalidraw.com.evil.example/scene.excalidraw",
      "https://notexcalidraw.com/scene.excalidraw",
      "https://localhost/api/secret",
      "https://127.0.0.1:8080/admin",
      "https://169.254.169.254/latest/meta-data/",
    ];

    for (const url of disallowed) {
      expect(() => resolveExternalSceneUrl(encodeURIComponent(url))).toThrow();
    }
  });

  it("rejects non-HTTPS protocols, relative URLs, credentials, and malformed encoding", () => {
    const disallowed = [
      "http://excalidraw.com/scene.excalidraw",
      ["javascript", "alert(1)"].join(":"),
      "data:application/json,{}",
      "file:///etc/passwd",
      "/api/internal/delete",
      "//excalidraw.com/scene.excalidraw",
      "https://user:pass@excalidraw.com/scene.excalidraw",
    ];

    for (const url of disallowed) {
      expect(() => resolveExternalSceneUrl(encodeURIComponent(url))).toThrow();
    }

    expect(() => resolveExternalSceneUrl("%ZZ")).toThrow();
  });

  it("rejects path traversal and backslashes", () => {
    const disallowed = [
      "https://excalidraw.com/scenes/../api/admin",
      "https://excalidraw.com/scenes/%2e%2e/api/admin",
      "https://excalidraw.com/scenes/..%2fapi/admin",
      "https://excalidraw.com/scenes/./test.excalidraw",
      "https://excalidraw.com/scenes\\..\\api",
    ];

    for (const url of disallowed) {
      expect(() => resolveExternalSceneUrl(encodeURIComponent(url))).toThrow();
    }
  });
});
