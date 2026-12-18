import { vi } from "vitest";

import { CaptureUpdateAction } from "@excalidraw/element";

import { copyTextToSystemClipboard } from "../clipboard";
import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { render, waitFor } from "../tests/test-utils";

import {
  actionCopyElementLink,
  actionLinkToElement,
} from "./actionElementLink";

vi.mock("../clipboard", async (importOriginal) => {
  const module = await importOriginal<typeof import("../clipboard")>();
  return {
    ...module,
    copyTextToSystemClipboard: vi.fn().mockResolvedValue(undefined),
  };
});

const { h } = window;

const copyMock = vi.mocked(copyTextToSystemClipboard);

const createScene = () => {
  const single = API.createElement({ id: "single" });
  const ungrouped = API.createElement({ id: "ungrouped", x: 200 });
  const g1 = API.createElement({ id: "g1", x: 400, groupIds: ["group"] });
  const g2 = API.createElement({ id: "g2", x: 600, groupIds: ["group"] });
  API.updateScene({
    elements: [single, ungrouped, g1, g2],
    captureUpdate: CaptureUpdateAction.NEVER,
  });
  return { single, ungrouped, g1, g2 };
};

beforeEach(() => {
  copyMock.mockClear();
  copyMock.mockResolvedValue(undefined);
});

describe("actionCopyElementLink", () => {
  beforeEach(async () => {
    await render(<Excalidraw />);
  });

  it("is enabled for a single element or a whole group only", () => {
    const { single, ungrouped, g1, g2 } = createScene();

    API.setSelectedElements([single]);
    expect(actionCopyElementLink.predicate!(h.elements, h.state)).toBe(true);

    API.setSelectedElements([g1, g2]);
    expect(actionCopyElementLink.predicate!(h.elements, h.state)).toBe(true);

    API.setSelectedElements([single, ungrouped]);
    expect(actionCopyElementLink.predicate!(h.elements, h.state)).toBe(false);

    API.setSelectedElements([]);
    expect(actionCopyElementLink.predicate!(h.elements, h.state)).toBe(false);
  });

  it("copies a link to the selected element and shows a toast", async () => {
    const { single } = createScene();
    API.setSelectedElements([single]);

    const result = await actionCopyElementLink.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );

    expect(copyMock).toHaveBeenCalledTimes(1);
    const link = new URL(copyMock.mock.calls[0][0] as string);
    expect(link.searchParams.get("element")).toBe("single");
    expect(result).toEqual({
      appState: {
        toast: { message: "Link copied to clipboard", closable: true },
      },
      captureUpdate: CaptureUpdateAction.EVENTUALLY,
    });
  });

  it("links to the group id when a whole group is selected", async () => {
    const { g1, g2 } = createScene();
    API.setSelectedElements([g1, g2]);

    await actionCopyElementLink.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );

    const link = new URL(copyMock.mock.calls[0][0] as string);
    expect(link.searchParams.get("element")).toBe("group");
  });

  it("does not copy anything when no linkable selection exists", async () => {
    const { single, ungrouped } = createScene();
    API.setSelectedElements([single, ungrouped]);

    const result = await actionCopyElementLink.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );

    expect(copyMock).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      appState: h.state,
      captureUpdate: CaptureUpdateAction.EVENTUALLY,
    });
    expect((result as any).appState.toast).toBe(null);
  });

  it("logs and skips the toast when copying fails", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    copyMock.mockRejectedValueOnce(new Error("denied"));
    const { single } = createScene();
    API.setSelectedElements([single]);

    const result = await actionCopyElementLink.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );

    expect(consoleError).toHaveBeenCalledWith(new Error("denied"));
    expect((result as any).appState).toBe(h.state);
    consoleError.mockRestore();
  });

  it("shows the toast when executed through the action manager", async () => {
    const { single } = createScene();
    API.setSelectedElements([single]);

    API.executeAction(actionCopyElementLink);

    await waitFor(() =>
      expect(h.state.toast?.message).toBe("Link copied to clipboard"),
    );
  });
});

describe("actionCopyElementLink with generateLinkForSelection", () => {
  it("uses the host-provided link generator", async () => {
    const generateLinkForSelection = vi.fn(
      (id: string, type: "element" | "group") => `custom://${type}/${id}`,
    );
    await render(
      <Excalidraw generateLinkForSelection={generateLinkForSelection} />,
    );
    const { g1, g2 } = createScene();
    API.setSelectedElements([g1, g2]);

    await actionCopyElementLink.perform(
      h.app.scene.getElementsIncludingDeleted(),
      h.state,
      null,
      h.app,
    );

    expect(generateLinkForSelection).toHaveBeenCalledWith("group", "group");
    expect(copyMock).toHaveBeenCalledWith("custom://group/group");
  });
});

describe("actionLinkToElement", () => {
  beforeEach(async () => {
    await render(<Excalidraw />);
  });

  it("is enabled only for a single element while the selector is closed", () => {
    const { single, g1, g2 } = createScene();

    API.setSelectedElements([single]);
    expect(actionLinkToElement.predicate!(h.elements, h.state, {}, h.app)).toBe(
      true,
    );

    API.setSelectedElements([g1, g2]);
    expect(actionLinkToElement.predicate!(h.elements, h.state, {}, h.app)).toBe(
      false,
    );

    API.setSelectedElements([single]);
    API.setAppState({
      openDialog: { name: "elementLinkSelector", sourceElementId: "single" },
    });
    expect(actionLinkToElement.predicate!(h.elements, h.state, {}, h.app)).toBe(
      false,
    );
  });

  it("opens the element link selector for the selected element", () => {
    const { single } = createScene();
    API.setSelectedElements([single]);

    API.executeAction(actionLinkToElement);

    expect(h.state.openDialog).toEqual({
      name: "elementLinkSelector",
      sourceElementId: "single",
    });
  });

  it("does nothing when more than one element is selected", () => {
    const { g1, g2 } = createScene();
    API.setSelectedElements([g1, g2]);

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
