import { DARK_THEME_FILTER, MIME_TYPES } from "@excalidraw/common";
import { pointFrom } from "@excalidraw/math";

import type { LocalPoint } from "@excalidraw/math";
import type {
  ExcalidrawElement,
  FileId,
  FractionalIndex,
  NonDeletedExcalidrawElement,
} from "@excalidraw/element/types";

import { exportToSvg } from "../scene/export";
import { API } from "../tests/helpers/api";

import type { BinaryFiles, DataURL } from "../types";

const withIndices = (elements: ExcalidrawElement[]) =>
  elements.map((element, i) => ({
    ...element,
    index: `a${i}` as FractionalIndex,
  })) as NonDeletedExcalidrawElement[];

const render = (
  elements: ExcalidrawElement[],
  {
    files = null,
    exportWithDarkMode = false,
    renderEmbeddables,
    frameRendering,
  }: {
    files?: BinaryFiles | null;
    exportWithDarkMode?: boolean;
    renderEmbeddables?: boolean;
    frameRendering?: {
      enabled: boolean;
      name: boolean;
      outline: boolean;
      clip: boolean;
    };
  } = {},
) =>
  exportToSvg(
    withIndices(elements),
    {
      exportBackground: false,
      viewBackgroundColor: "#ffffff",
      exportWithDarkMode,
      frameRendering,
    },
    files,
    { renderEmbeddables, skipInliningFonts: true },
  );

const svgFile = (id: string): BinaryFiles => ({
  [id]: {
    id: id as FileId,
    mimeType: MIME_TYPES.svg,
    dataURL: "data:image/svg+xml;base64,PHN2Zy8+" as DataURL,
    created: 1,
  },
});

describe("renderSceneToSvg", () => {
  it("renders shapes with opacity, ids and links", async () => {
    const svg = await render([
      API.createElement({ type: "rectangle", id: "rect", opacity: 50 }),
      API.createElement({ type: "diamond", id: "diamond", x: 200 }),
      {
        ...API.createElement({ type: "ellipse", id: "ellipse", x: 400 }),
        link: "https://example.com",
      },
    ]);

    const rect = svg.querySelector('[data-id="rect"]')!;
    expect(rect).not.toBeNull();
    expect(rect.getAttribute("stroke-opacity")).toBe("0.5");
    expect(rect.getAttribute("fill-opacity")).toBe("0.5");
    expect(svg.querySelector('[data-id="diamond"]')).not.toBeNull();

    const anchor = svg.querySelector("a")!;
    expect(anchor.getAttribute("href")).toBe("https://example.com");
    expect(anchor.querySelector('[data-id="ellipse"]')).not.toBeNull();
  });

  it("skips deleted elements", async () => {
    const svg = await render([
      API.createElement({ type: "rectangle", id: "visible" }),
      API.createElement({ type: "rectangle", id: "deleted", isDeleted: true }),
    ]);
    expect(svg.querySelector('[data-id="visible"]')).not.toBeNull();
    expect(svg.querySelector('[data-id="deleted"]')).toBeNull();
  });

  it("renders text with its container and applies opacity", async () => {
    const container = API.createElement({
      type: "rectangle",
      id: "container",
      boundElements: [{ type: "text", id: "label" }],
    });
    const label = API.createElement({
      type: "text",
      id: "label",
      text: "hello\nworld",
      containerId: "container",
      opacity: 40,
    });
    const svg = await render([container, label]);

    const textNode = svg.querySelector('[data-id="label"]')!;
    expect(textNode).not.toBeNull();
    expect(textNode.getAttribute("stroke-opacity")).toBe("0.4");
    expect(textNode.getAttribute("fill-opacity")).toBe("0.4");
    expect(
      Array.from(textNode.querySelectorAll("text")).map((t) => t.textContent),
    ).toEqual(["hello", "world"]);
  });

  it("masks the arrow under its label", async () => {
    const arrow = API.createElement({
      type: "arrow",
      id: "arrow",
      points: [pointFrom<LocalPoint>(0, 0), pointFrom<LocalPoint>(300, 0)],
      width: 300,
      height: 0,
      boundElements: [{ type: "text", id: "arrow-label" }],
      opacity: 60,
    });
    const label = API.createElement({
      type: "text",
      id: "arrow-label",
      text: "label",
      containerId: "arrow",
    });
    const svg = await render([arrow, label]);

    const mask = svg.querySelector("mask");
    expect(mask?.id).toContain("mask-");
    const arrowNode = svg.querySelector('[data-id="arrow"]')!;
    expect(arrowNode.getAttribute("mask")).toBe(`url(#${mask!.id})`);
    expect(svg.querySelector('[data-id="arrow-label"]')).not.toBeNull();
  });

  it("renders freedraw strokes as filled paths", async () => {
    const svg = await render([
      API.createElement({
        type: "freedraw",
        id: "freedraw",
        points: [
          pointFrom<LocalPoint>(0, 0),
          pointFrom<LocalPoint>(20, 10),
          pointFrom<LocalPoint>(40, 0),
        ],
        opacity: 50,
      }),
    ]);

    const node = svg.querySelector('[data-id="freedraw"]')!;
    expect(node.getAttribute("stroke-opacity")).toBe("0.5");
    expect(node.querySelector("path")?.getAttribute("d")).toMatch(/^M/);
  });

  it("renders images as reusable symbols, mirrored and rounded", async () => {
    const files = svgFile("file1");
    const image = (id: string, x: number) =>
      API.createElement({
        type: "image",
        id,
        x,
        fileId: "file1",
        status: "saved",
        scale: [-1, 1],
        roundness: { type: 3 },
      });

    const svg = await render([image("img1", 0), image("img2", 200)], {
      files,
      exportWithDarkMode: true,
    });

    const symbols = svg.querySelectorAll("symbol");
    expect(symbols).toHaveLength(1);
    expect(symbols[0].id).toBe("image-file1");
    expect(symbols[0].querySelector("image")?.getAttribute("href")).toBe(
      files.file1.dataURL,
    );

    const uses = svg.querySelectorAll("use");
    expect(uses).toHaveLength(2);
    expect(uses[0].getAttribute("href")).toBe("#image-file1");
    expect(uses[0].getAttribute("transform")).toContain("scale(-1 1)");
    expect(uses[0].parentElement?.getAttribute("filter")).toBe(
      DARK_THEME_FILTER,
    );
    expect(svg.querySelector("#image-clipPath-img1 rect")).not.toBeNull();
    const clipped = svg.querySelector(
      '[clip-path="url(#image-clipPath-img1)"]',
    );
    expect(clipped?.querySelector("use")?.getAttribute("href")).toBe(
      "#image-file1",
    );
  });

  it("masks cropped images", async () => {
    const svg = await render(
      [
        {
          ...API.createElement({
            type: "image",
            id: "cropped",
            width: 50,
            height: 50,
            fileId: "file1",
            status: "saved",
          }),
          crop: {
            x: 10,
            y: 10,
            width: 50,
            height: 50,
            naturalWidth: 100,
            naturalHeight: 100,
          },
        },
      ],
      { files: svgFile("file1") },
    );

    expect(svg.querySelector("symbol")?.id).toMatch(/^image-crop-file1-/);
    expect(svg.querySelector("#mask-image-crop-cropped rect")).not.toBeNull();
    const masked = svg.querySelector('[mask="url(#mask-image-crop-cropped)"]');
    expect(masked?.querySelector("use")).not.toBeNull();
  });

  it("does not render images without file data", async () => {
    const svg = await render([
      API.createElement({
        type: "image",
        id: "missing",
        fileId: "nope",
        status: "saved",
      }),
    ]);
    expect(svg.querySelector("use")).toBeNull();
  });

  it("renders embeddables as iframes or, when disabled, as links", async () => {
    const embeddable = {
      ...API.createElement({ type: "embeddable", id: "embed" }),
      link: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    };

    const withIframe = await render([embeddable], { renderEmbeddables: true });
    expect(withIframe.querySelector("foreignObject iframe")).not.toBeNull();

    const withLink = await render([embeddable], { renderEmbeddables: false });
    expect(withLink.querySelector("foreignObject")).toBeNull();
    const anchor = withLink.querySelector('a[target="_blank"]');
    expect(anchor?.getAttribute("href")).toBe(embeddable.link);
  });

  it("outlines frames and clips their children when frame rendering is on", async () => {
    const frame = API.createElement({
      type: "frame",
      id: "frame",
      width: 300,
      height: 300,
    });
    const child = API.createElement({
      type: "rectangle",
      id: "child",
      x: 10,
      frameId: "frame",
    });

    const svg = await render([frame, child], {
      frameRendering: { enabled: true, name: true, outline: true, clip: true },
    });

    expect(svg.querySelector('rect[data-id="frame"]')).not.toBeNull();
    const clipPath = svg.querySelector("clipPath");
    expect(clipPath).not.toBeNull();
    const clipped = svg
      .querySelector('[data-id="child"]')!
      .closest("g[clip-path]");
    expect(clipped?.getAttribute("clip-path")).toContain(clipPath!.id);

    const noFrame = await render([frame, child], {
      frameRendering: {
        enabled: false,
        name: false,
        outline: false,
        clip: false,
      },
    });
    expect(noFrame.querySelector('rect[data-id="frame"]')).toBeNull();
    expect(noFrame.querySelector("g[clip-path]")).toBeNull();
  });
});
