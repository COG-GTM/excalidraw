import { vi } from "vitest";

import { ELEMENT_LINK_KEY } from "@excalidraw/common";

import { copyTextToSystemClipboard } from "../clipboard";
import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { act, render } from "../tests/test-utils";

import {
  actionCopyElementLink,
  actionLinkToElement,
} from "./actionElementLink";

vi.mock("../clipboard", async (importOriginal) => {
  const module = await importOriginal<typeof import("../clipboard")>();
  return {
    ...module,
    copyTextToSystemClipboard: vi.fn(),
  };
});

const { h } = window;

const copyMock = vi.mocked(copyTextToSystemClipboard);

const createScene = () => {
  const rect = API.createElement({ type: "rectangle", id: "rect" });
  const g1 = API.createElement({
    type: "rectangle",
    id: "g1",
    groupIds: ["group"],
  });
  const g2 = API.createElement({
    type: "ellipse",
    id: "g2",
    groupIds: ["group"],
  });
  API.setElements([rect, g1, g2]);
  return { rect, g1, g2 };
};

describe("actionElementLink", () => {
  beforeEach(async () => {
    copyMock.mockReset();
    copyMock.mockResolvedValue(undefined);
  });

  describe("copyElementLink", () => {
    beforeEach(async () => {
      await render(<Excalidraw />);
    });

    it("is enabled for one element or a single group only", () => {
      const { rect, g1, g2 } = createScene();
      const predicate = () =>
        actionCopyElementLink.predicate!(h.elements, h.state);

      API.setSelectedElements([]);
      expect(predicate()).toBe(false);

      API.setSelectedElements([rect]);
      expect(predicate()).toBe(true);

      API.setSelectedElements([g1, g2]);
      expect(predicate()).toBe(true);

      API.setSelectedElements([rect, g1]);
      expect(predicate()).toBe(false);
    });

    it("copies a link to the selected element and shows a toast", async () => {
      const { rect } = createScene();
      API.setSelectedElements([rect]);

      const result = await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(copyMock).toHaveBeenCalledTimes(1);
      const link = new URL(copyMock.mock.calls[0][0] as string);
      expect(link.host).toBe(window.location.host);
      expect(link.searchParams.get(ELEMENT_LINK_KEY)).toBe(rect.id);
      expect(result).toMatchObject({
        appState: {
          toast: { message: "Link copied to clipboard", closable: true },
        },
      });
    });

    it("copies a link to the group when a whole group is selected", async () => {
      const { g1, g2 } = createScene();
      API.setSelectedElements([g1, g2]);

      await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      const link = new URL(copyMock.mock.calls[0][0] as string);
      expect(link.host).toBe(window.location.host);
      expect(link.searchParams.get(ELEMENT_LINK_KEY)).toBe("group");
    });

    it("doesn't copy anything when there's nothing linkable selected", async () => {
      const { rect, g1 } = createScene();
      API.setSelectedElements([rect, g1]);

      const result = await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(copyMock).not.toHaveBeenCalled();
      expect(result).toMatchObject({ appState: h.state });
      expect((result as any).appState.toast).toBe(h.state.toast);
    });

    it("swallows clipboard errors without showing a toast", async () => {
      const { rect } = createScene();
      API.setSelectedElements([rect]);
      copyMock.mockRejectedValueOnce(new Error("denied"));
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      const result = await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(consoleError).toHaveBeenCalledWith(new Error("denied"));
      expect(result).toMatchObject({ appState: h.state, elements: h.elements });
      consoleError.mockRestore();
    });
  });

  describe("copyElementLink with generateLinkForSelection", () => {
    it("uses the host-provided link generator", async () => {
      const generateLinkForSelection = vi.fn(
        (id: string, type: "element" | "group") =>
          `https://example.com/${type}/${id}`,
      );
      await render(
        <Excalidraw generateLinkForSelection={generateLinkForSelection} />,
      );
      const { rect } = createScene();
      API.setSelectedElements([rect]);

      await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(generateLinkForSelection).toHaveBeenCalledWith(rect.id, "element");
      expect(copyMock).toHaveBeenCalledWith(
        `https://example.com/element/${rect.id}`,
      );
    });
  });

  describe("linkToElement", () => {
    beforeEach(async () => {
      await render(<Excalidraw />);
    });

    it("is enabled only for a single element when the selector is closed", () => {
      const { rect, g1, g2 } = createScene();
      const predicate = () =>
        actionLinkToElement.predicate!(h.elements, h.state, h.app.props, h.app);

      API.setSelectedElements([rect]);
      expect(predicate()).toBe(true);

      API.setSelectedElements([g1, g2]);
      expect(predicate()).toBe(false);

      API.setSelectedElements([rect]);
      act(() => {
        h.setState({
          openDialog: { name: "elementLinkSelector", sourceElementId: rect.id },
        });
      });
      expect(predicate()).toBe(false);
    });

    it("opens the element link selector for the selected element", () => {
      const { rect } = createScene();
      API.setSelectedElements([rect]);

      API.executeAction(actionLinkToElement);

      expect(h.state.openDialog).toEqual({
        name: "elementLinkSelector",
        sourceElementId: rect.id,
      });
    });

    it("does nothing when more than one element is selected", () => {
      const { g1, g2 } = createScene();
      API.setSelectedElements([g1, g2]);

      API.executeAction(actionLinkToElement);

      expect(h.state.openDialog).toBe(null);
    });
  });
});
