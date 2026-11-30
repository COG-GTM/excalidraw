import React from "react";
import { vi } from "vitest";

import { ELEMENT_LINK_KEY } from "@excalidraw/common";
import { CaptureUpdateAction } from "@excalidraw/element";

import { copyTextToSystemClipboard } from "../clipboard";
import { t } from "../i18n";
import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { act, render, waitFor } from "../tests/test-utils";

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

describe("actionElementLink", () => {
  beforeEach(async () => {
    copyMock.mockReset();
    copyMock.mockResolvedValue(undefined);
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  describe("copyElementLink", () => {
    it("is enabled for a single element or a single group", () => {
      const a = API.createElement({ type: "rectangle", groupIds: ["g1"] });
      const b = API.createElement({ type: "ellipse", groupIds: ["g1"] });
      const c = API.createElement({ type: "diamond" });
      API.setElements([a, b, c]);

      const predicate = () =>
        actionCopyElementLink.predicate!(h.elements, h.state);

      API.setSelectedElements([c]);
      expect(predicate()).toBe(true);

      API.setSelectedElements([a, b]);
      expect(predicate()).toBe(true);

      API.setSelectedElements([a, c]);
      expect(predicate()).toBe(false);

      API.clearSelection();
      expect(predicate()).toBe(false);
    });

    it("copies a default element link for a single element and shows a toast", async () => {
      const rect = API.createElement({ type: "rectangle", id: "rect-id" });
      API.setElements([rect]);
      API.setSelectedElements([rect]);

      const result = await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(copyMock).toHaveBeenCalledTimes(1);
      const link = new URL(copyMock.mock.calls[0][0] as string);
      expect(link.origin + link.pathname).toBe(
        window.location.origin + window.location.pathname,
      );
      expect(link.searchParams.get(ELEMENT_LINK_KEY)).toBe("rect-id");
      expect(result).toEqual({
        appState: {
          toast: { message: t("toast.elementLinkCopied"), closable: true },
        },
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });

    it("links to the group when a whole group is selected", async () => {
      const a = API.createElement({ type: "rectangle", groupIds: ["g1"] });
      const b = API.createElement({ type: "ellipse", groupIds: ["g1"] });
      API.setElements([a, b]);
      API.setSelectedElements([a, b]);

      await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      const link = new URL(copyMock.mock.calls[0][0] as string);
      expect(link.origin + link.pathname).toBe(
        window.location.origin + window.location.pathname,
      );
      expect(link.searchParams.get(ELEMENT_LINK_KEY)).toBe("g1");
    });

    it("updates appState with the toast when executed through the action manager", async () => {
      const rect = API.createElement({ type: "rectangle" });
      API.setElements([rect]);
      API.setSelectedElements([rect]);

      await act(async () => {
        h.app.actionManager.executeAction(actionCopyElementLink);
      });

      await waitFor(() =>
        expect(h.state.toast?.message).toBe(t("toast.elementLinkCopied")),
      );
    });

    it("does not copy anything for an invalid selection", async () => {
      const a = API.createElement({ type: "rectangle" });
      const b = API.createElement({ type: "ellipse" });
      API.setElements([a, b]);
      API.setSelectedElements([a, b]);

      const appState = h.state;
      const result = await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        appState,
        null,
        h.app,
      );

      expect(copyMock).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        appState,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    });

    it("swallows clipboard errors and does not show a toast", async () => {
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      copyMock.mockRejectedValueOnce(new Error("clipboard denied"));
      const rect = API.createElement({ type: "rectangle" });
      API.setElements([rect]);
      API.setSelectedElements([rect]);

      const appState = h.state;
      const result = await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        appState,
        null,
        h.app,
      );

      expect(consoleError).toHaveBeenCalledWith(
        expect.objectContaining({ message: "clipboard denied" }),
      );
      expect(result).toMatchObject({
        appState,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      consoleError.mockRestore();
    });
  });

  describe("copyElementLink with generateLinkForSelection", () => {
    it("uses the host-provided link generator", async () => {
      const generateLinkForSelection = vi.fn(
        (id: string, type: "element" | "group") => `custom://${type}/${id}`,
      );
      await render(
        <Excalidraw generateLinkForSelection={generateLinkForSelection} />,
      );
      const rect = API.createElement({ type: "rectangle", id: "r1" });
      API.setElements([rect]);
      API.setSelectedElements([rect]);

      await actionCopyElementLink.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null,
        h.app,
      );

      expect(generateLinkForSelection).toHaveBeenCalledWith("r1", "element");
      expect(copyMock).toHaveBeenCalledWith("custom://element/r1");
    });
  });

  describe("linkToElement", () => {
    it("is enabled only for a single element when the selector is not open", () => {
      const a = API.createElement({ type: "rectangle" });
      const b = API.createElement({ type: "ellipse" });
      API.setElements([a, b]);

      API.setSelectedElements([a]);
      expect(
        actionLinkToElement.predicate!(h.elements, h.state, h.app.props, h.app),
      ).toBe(true);

      expect(
        actionLinkToElement.predicate!(
          h.elements,
          {
            ...h.state,
            openDialog: { name: "elementLinkSelector", sourceElementId: a.id },
          },
          h.app.props,
          h.app,
        ),
      ).toBe(false);

      API.setSelectedElements([a, b]);
      expect(
        actionLinkToElement.predicate!(h.elements, h.state, h.app.props, h.app),
      ).toBe(false);
    });

    it("opens the element link selector for the selected element", () => {
      const rect = API.createElement({ type: "rectangle" });
      API.setElements([rect]);
      API.setSelectedElements([rect]);

      API.executeAction(actionLinkToElement);

      expect(h.state.openDialog).toEqual({
        name: "elementLinkSelector",
        sourceElementId: rect.id,
      });
    });

    it("does nothing when more than one element is selected", () => {
      const a = API.createElement({ type: "rectangle", groupIds: ["g1"] });
      const b = API.createElement({ type: "ellipse", groupIds: ["g1"] });
      API.setElements([a, b]);
      API.setSelectedElements([a, b]);

      const appState = h.state;
      const result = actionLinkToElement.perform(
        h.app.scene.getElementsIncludingDeleted(),
        appState,
        null,
        h.app,
      );

      expect(result).toMatchObject({
        appState,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });

      API.executeAction(actionLinkToElement);
      expect(h.state.openDialog).toBe(null);
    });
  });
});
