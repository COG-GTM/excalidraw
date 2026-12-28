import { ELEMENT_LINK_KEY } from "@excalidraw/common";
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
    copyTextToSystemClipboard: vi.fn(),
  };
});

const { h } = window;

const copyTextMock = vi.mocked(copyTextToSystemClipboard);

const seed = () => {
  const rect = API.createElement({ id: "rect" });
  const grouped1 = API.createElement({ id: "g1a", groupIds: ["group1"] });
  const grouped2 = API.createElement({ id: "g1b", groupIds: ["group1"] });
  const loose = API.createElement({ id: "loose" });
  API.setElements([rect, grouped1, grouped2, loose]);
  return { rect, grouped1, grouped2, loose };
};

describe("actionElementLink", () => {
  beforeEach(() => {
    copyTextMock.mockReset();
    copyTextMock.mockResolvedValue(undefined);
  });

  describe("actionCopyElementLink", () => {
    beforeEach(async () => {
      await render(<Excalidraw />);
    });

    it("is enabled for a single element or a single group only", () => {
      const { rect, grouped1, grouped2, loose } = seed();
      const predicate = () =>
        actionCopyElementLink.predicate!(h.elements, h.state);

      API.setSelectedElements([]);
      expect(predicate()).toBe(false);

      API.setSelectedElements([rect]);
      expect(predicate()).toBe(true);

      API.setSelectedElements([grouped1, grouped2]);
      expect(predicate()).toBe(true);

      API.setSelectedElements([rect, loose]);
      expect(predicate()).toBe(false);
    });

    it("copies a link to the selected element and shows a toast", async () => {
      const { rect } = seed();
      API.setSelectedElements([rect]);

      const result = await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(copyTextMock).toHaveBeenCalledTimes(1);
      const url = new URL(copyTextMock.mock.calls[0][0] as string);
      expect(url.searchParams.get(ELEMENT_LINK_KEY)).toBe(rect.id);
      expect(result).toMatchObject({
        appState: { toast: { closable: true } },
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      expect(
        result && result.appState && result.appState.toast?.message,
      ).toBeTruthy();
    });

    it("copies a link to the group when a whole group is selected", async () => {
      const { grouped1, grouped2 } = seed();
      API.setSelectedElements([grouped1, grouped2]);

      await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      const url = new URL(copyTextMock.mock.calls[0][0] as string);
      expect(url.searchParams.get(ELEMENT_LINK_KEY)).toBe("group1");
    });

    it("does nothing when the selection cannot be linked", async () => {
      const { rect, loose } = seed();
      API.setSelectedElements([rect, loose]);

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

    it("logs and leaves state unchanged when copying fails", async () => {
      const { rect } = seed();
      API.setSelectedElements([rect]);
      const error = new Error("clipboard denied");
      copyTextMock.mockRejectedValueOnce(error);
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      const result = await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(consoleError).toHaveBeenCalledWith(error);
      expect(result).toMatchObject({
        appState: h.state,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      expect(result && result.appState?.toast).toBeFalsy();
      consoleError.mockRestore();
    });
  });

  it("uses the host app's generateLinkForSelection when provided", async () => {
    const generateLinkForSelection = vi.fn(
      (id: string, type: "element" | "group") => `custom://${type}/${id}`,
    );
    await render(
      <Excalidraw generateLinkForSelection={generateLinkForSelection} />,
    );
    const { rect } = seed();
    API.setSelectedElements([rect]);

    await actionCopyElementLink.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );

    expect(generateLinkForSelection).toHaveBeenCalledWith(rect.id, "element");
    expect(copyTextMock).toHaveBeenCalledWith(`custom://element/${rect.id}`);
  });

  describe("actionLinkToElement", () => {
    beforeEach(async () => {
      await render(<Excalidraw />);
    });

    it("is enabled only for a single element when the selector isn't open", () => {
      const { rect, grouped1, grouped2 } = seed();
      const predicate = () =>
        actionLinkToElement.predicate!(h.elements, h.state, h.app.props, h.app);

      API.setSelectedElements([rect]);
      expect(predicate()).toBe(true);

      API.setSelectedElements([grouped1, grouped2]);
      expect(predicate()).toBe(false);

      API.setSelectedElements([rect]);
      API.setAppState({
        openDialog: { name: "elementLinkSelector", sourceElementId: rect.id },
      });
      expect(predicate()).toBe(false);
    });

    it("opens the element link selector for the selected element", () => {
      const { rect } = seed();
      API.setSelectedElements([rect]);

      API.executeAction(actionLinkToElement);

      expect(h.state.openDialog).toEqual({
        name: "elementLinkSelector",
        sourceElementId: rect.id,
      });
    });

    it("does not open the selector for a multi-element selection", () => {
      const { grouped1, grouped2 } = seed();
      API.setSelectedElements([grouped1, grouped2]);

      const result = actionLinkToElement.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        appState: h.state,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      expect(h.state.openDialog).toBe(null);
    });
  });
});
