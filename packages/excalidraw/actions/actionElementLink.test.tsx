import { vi } from "vitest";

import { CaptureUpdateAction } from "@excalidraw/element";

import { copyTextToSystemClipboard } from "../clipboard";
import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { render } from "../tests/test-utils";

import {
  actionCopyElementLink,
  actionLinkToElement,
} from "./actionElementLink";

vi.mock("../clipboard", async (importOriginal) => {
  const module = await importOriginal<typeof import("../clipboard")>();
  return {
    ...module,
    copyTextToSystemClipboard: vi.fn(() => Promise.resolve()),
  };
});

const copyTextMock = vi.mocked(copyTextToSystemClipboard);

const { h } = window;

const createRect = (opts: { id?: string; groupIds?: string[] } = {}) =>
  API.createElement({
    type: "rectangle",
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    ...opts,
  });

describe("actionElementLink", () => {
  beforeEach(() => {
    copyTextMock.mockClear();
    copyTextMock.mockImplementation(() => Promise.resolve());
  });

  describe("copyElementLink", () => {
    beforeEach(async () => {
      await render(<Excalidraw />);
    });

    it("predicate is true for a single element or one group, false otherwise", () => {
      const a = createRect({ groupIds: ["g1"] });
      const b = createRect({ groupIds: ["g1"] });
      const c = createRect();
      API.setElements([a, b, c]);

      API.setSelectedElements([]);
      expect(
        actionCopyElementLink.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
        ),
      ).toBe(false);

      API.setSelectedElements([c]);
      expect(
        actionCopyElementLink.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
        ),
      ).toBe(true);

      API.setSelectedElements([a, b]);
      expect(
        actionCopyElementLink.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
        ),
      ).toBe(true);

      API.setSelectedElements([a, c]);
      expect(
        actionCopyElementLink.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
        ),
      ).toBe(false);
    });

    it("copies a link to a single element and shows a toast", async () => {
      const rect = createRect({ id: "rect-1" });
      API.setElements([rect]);
      API.setSelectedElements([rect]);

      const result = await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(copyTextMock).toHaveBeenCalledTimes(1);
      const link = new URL(copyTextMock.mock.calls[0][0] as string);
      expect(link.searchParams.get("element")).toBe("rect-1");
      expect(result).toEqual({
        appState: {
          toast: { message: "Link copied to clipboard", closable: true },
        },
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });

    it("copies a link to the selected group", async () => {
      const a = createRect({ groupIds: ["group-1"] });
      const b = createRect({ groupIds: ["group-1"] });
      API.setElements([a, b]);
      API.setSelectedElements([a, b]);

      await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      const link = new URL(copyTextMock.mock.calls[0][0] as string);
      expect(link.searchParams.get("element")).toBe("group-1");
    });

    it("leaves state unchanged without copying when nothing is linkable", async () => {
      API.setElements([createRect(), createRect()]);
      API.setSelectedElements([...h.app.scene.getNonDeletedElements()]);

      const result = await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(copyTextMock).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        appState: h.state,
        elements: h.elements,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });

    it("logs and returns unchanged state when copying fails", async () => {
      const error = new Error("denied");
      copyTextMock.mockImplementation(() => Promise.reject(error));
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const rect = createRect();
      API.setElements([rect]);
      API.setSelectedElements([rect]);

      const result = await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(errorSpy).toHaveBeenCalledWith(error);
      expect(result).toMatchObject({
        appState: h.state,
        elements: h.elements,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      errorSpy.mockRestore();
    });
  });

  it("copyElementLink uses the host generateLinkForSelection prop", async () => {
    const generateLinkForSelection = vi.fn(
      (id: string, type: "element" | "group") => `custom://${type}/${id}`,
    );
    await render(
      <Excalidraw generateLinkForSelection={generateLinkForSelection} />,
    );
    const rect = createRect({ id: "rect-2" });
    API.setElements([rect]);
    API.setSelectedElements([rect]);

    await actionCopyElementLink.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );

    expect(generateLinkForSelection).toHaveBeenCalledWith("rect-2", "element");
    expect(copyTextMock).toHaveBeenCalledWith("custom://element/rect-2");
  });

  describe("linkToElement", () => {
    beforeEach(async () => {
      await render(<Excalidraw />);
    });

    it("predicate requires exactly one selected element and no open link dialog", () => {
      const a = createRect({ groupIds: ["g1"] });
      const b = createRect({ groupIds: ["g1"] });
      API.setElements([a, b]);

      API.setSelectedElements([a]);
      expect(
        actionLinkToElement.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(true);

      API.setSelectedElements([a, b]);
      expect(
        actionLinkToElement.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);

      API.setSelectedElements([a]);
      API.setAppState({
        openDialog: { name: "elementLinkSelector", sourceElementId: a.id },
      });
      expect(
        actionLinkToElement.predicate!(
          h.app.scene.getElementsIncludingDeleted(),
          h.state,
          h.app.props,
          h.app,
        ),
      ).toBe(false);
    });

    it("opens the element link selector for the selected element", () => {
      const rect = createRect();
      API.setElements([rect]);
      API.setSelectedElements([rect]);

      API.executeAction(actionLinkToElement);

      expect(h.state.openDialog).toEqual({
        name: "elementLinkSelector",
        sourceElementId: rect.id,
      });
    });

    it("does nothing when more than one element is selected", () => {
      const a = createRect({ groupIds: ["g1"] });
      const b = createRect({ groupIds: ["g1"] });
      API.setElements([a, b]);
      API.setSelectedElements([a, b]);

      const result = actionLinkToElement.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        appState: h.state,
        elements: h.elements,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      expect(h.state.openDialog).toBe(null);
    });
  });
});
