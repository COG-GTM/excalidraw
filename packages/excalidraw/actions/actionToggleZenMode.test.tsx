import { fireEvent, waitFor } from "@testing-library/react";
import React from "react";

import { CODES } from "@excalidraw/common";
import { CaptureUpdateAction } from "@excalidraw/element";

import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { render } from "../tests/test-utils";

import { actionToggleZenMode } from "./actionToggleZenMode";

const { h } = window;

describe("actionToggleZenMode", () => {
  describe("predicate", () => {
    it("is enabled on desktop when the host does not control zen mode", async () => {
      await render(<Excalidraw />);

      expect(
        actionToggleZenMode.predicate!(h.elements, h.state, h.app.props, h.app),
      ).toBe(true);
    });

    it("is disabled when the host passes the zenModeEnabled prop", async () => {
      await render(<Excalidraw zenModeEnabled={false} />);

      expect(
        actionToggleZenMode.predicate!(h.elements, h.state, h.app.props, h.app),
      ).toBe(false);
    });

    it("is disabled on phone form factor", async () => {
      await render(<Excalidraw UIOptions={{ getFormFactor: () => "phone" }} />);
      fireEvent.resize(window);
      await waitFor(() =>
        expect(h.app.editorInterface.formFactor).toBe("phone"),
      );

      expect(
        actionToggleZenMode.predicate!(h.elements, h.state, h.app.props, h.app),
      ).toBe(false);
    });
  });

  describe("keyTest", () => {
    it("matches Alt+Z by physical key code", () => {
      expect(
        actionToggleZenMode.keyTest!(
          new KeyboardEvent("keydown", { altKey: true, code: CODES.Z }),
        ),
      ).toBe(true);
    });

    it("does not match without Alt, with Ctrl, or on another key", () => {
      expect(
        actionToggleZenMode.keyTest!(
          new KeyboardEvent("keydown", { code: CODES.Z }),
        ),
      ).toBe(false);
      expect(
        actionToggleZenMode.keyTest!(
          new KeyboardEvent("keydown", {
            altKey: true,
            ctrlKey: true,
            code: CODES.Z,
          }),
        ),
      ).toBe(false);
      expect(
        actionToggleZenMode.keyTest!(
          new KeyboardEvent("keydown", { altKey: true, code: "KeyG" }),
        ),
      ).toBe(false);
    });
  });

  describe("perform", () => {
    beforeEach(async () => {
      await render(<Excalidraw handleKeyboardGlobally={true} />);
    });

    it("toggles zenModeEnabled on and off and reflects it in checked", () => {
      expect(h.state.zenModeEnabled).toBe(false);
      expect(actionToggleZenMode.checked!(h.state)).toBe(false);

      API.executeAction(actionToggleZenMode);
      expect(h.state.zenModeEnabled).toBe(true);
      expect(actionToggleZenMode.checked!(h.state)).toBe(true);

      API.executeAction(actionToggleZenMode);
      expect(h.state.zenModeEnabled).toBe(false);
      expect(actionToggleZenMode.checked!(h.state)).toBe(false);
    });

    it("returns an EVENTUALLY update and leaves elements untouched", () => {
      const rect = API.createElement({ type: "rectangle" });
      API.setElements([rect]);
      const before = { ...rect };

      const result = actionToggleZenMode.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
      );

      expect(result).not.toBe(false);
      if (result) {
        expect(result.captureUpdate).toBe(CaptureUpdateAction.EVENTUALLY);
        expect(result.appState?.zenModeEnabled).toBe(true);
        expect("elements" in result).toBe(false);
      }
      expect(h.elements).toEqual([before]);
    });

    it("does not add an undo entry", () => {
      expect(h.history.isUndoStackEmpty).toBe(true);

      API.executeAction(actionToggleZenMode);

      expect(h.state.zenModeEnabled).toBe(true);
      expect(h.history.isUndoStackEmpty).toBe(true);
    });

    it("toggles via the Alt+Z keyboard shortcut", () => {
      fireEvent.keyDown(document, { altKey: true, code: CODES.Z });
      expect(h.state.zenModeEnabled).toBe(true);

      fireEvent.keyDown(document, { altKey: true, code: CODES.Z });
      expect(h.state.zenModeEnabled).toBe(false);
    });

    it("ignores Ctrl+Alt+Z", () => {
      fireEvent.keyDown(document, {
        altKey: true,
        ctrlKey: true,
        code: CODES.Z,
      });
      expect(h.state.zenModeEnabled).toBe(false);
    });
  });

  describe("host control and view mode", () => {
    it("keeps the host-controlled value when the action runs", async () => {
      await render(<Excalidraw zenModeEnabled={false} />);

      API.executeAction(actionToggleZenMode);

      expect(h.state.zenModeEnabled).toBe(false);
    });

    it("works in view mode", async () => {
      await render(
        <Excalidraw handleKeyboardGlobally={true} viewModeEnabled={true} />,
      );
      expect(actionToggleZenMode.viewMode).toBe(true);

      fireEvent.keyDown(document, { altKey: true, code: CODES.Z });

      expect(h.state.viewModeEnabled).toBe(true);
      expect(h.state.zenModeEnabled).toBe(true);
    });
  });

  describe("UI", () => {
    it("shows the exit zen mode button only while zen mode is on, and clicking it exits", async () => {
      const { container } = await render(<Excalidraw />);
      const button =
        container.querySelector<HTMLButtonElement>(".disable-zen-mode")!;

      expect(button).not.toBe(null);
      expect(button.classList).not.toContain("disable-zen-mode--visible");

      API.executeAction(actionToggleZenMode);
      expect(button.classList).toContain("disable-zen-mode--visible");

      fireEvent.click(button);
      expect(h.state.zenModeEnabled).toBe(false);
      expect(button.classList).not.toContain("disable-zen-mode--visible");
    });
  });

  it("trackEvent predicate is true only when entering zen mode", async () => {
    await render(<Excalidraw />);
    const { trackEvent } = actionToggleZenMode;
    if (!trackEvent) {
      throw new Error("expected trackEvent config");
    }

    expect(trackEvent.predicate!({ ...h.state, zenModeEnabled: false })).toBe(
      true,
    );
    expect(trackEvent.predicate!({ ...h.state, zenModeEnabled: true })).toBe(
      false,
    );
  });
});
