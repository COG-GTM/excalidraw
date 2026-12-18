import { fireEvent, render as rtlRender } from "@testing-library/react";
import { vi } from "vitest";

import { Excalidraw } from "../index";
import { act, render } from "../tests/test-utils";

import { actionGoToCollaborator } from "./actionNavigate";

import type { Collaborator, SocketId } from "../types";

const { h } = window;

const execute = (collaborator: Collaborator) =>
  act(() => {
    h.app.actionManager.executeAction(
      actionGoToCollaborator,
      "api",
      collaborator,
    );
  });

describe("actionGoToCollaborator perform", () => {
  const onUserFollow = vi.fn();

  beforeEach(async () => {
    onUserFollow.mockClear();
    await render(
      <Excalidraw
        onUserFollow={onUserFollow}
        userToFollow={{ socketId: "followed" as SocketId, username: "Ann" }}
      />,
    );
  });

  it("emits a FOLLOW intent for another collaborator", () => {
    execute({ socketId: "other" as SocketId, username: "Bob" });

    expect(onUserFollow).toHaveBeenCalledTimes(1);
    expect(onUserFollow).toHaveBeenCalledWith({
      userToFollow: { socketId: "other", username: "Bob" },
      action: "FOLLOW",
    });
  });

  it("falls back to an empty username", () => {
    execute({ socketId: "other" as SocketId });

    expect(onUserFollow).toHaveBeenCalledWith({
      userToFollow: { socketId: "other", username: "" },
      action: "FOLLOW",
    });
  });

  it("closes the canvas menu and leaves a closed menu closed", () => {
    act(() => h.setState({ openMenu: "canvas" }));
    execute({ socketId: "other" as SocketId });
    expect(h.state.openMenu).toBe(null);

    act(() => h.setState({ openMenu: null }));
    execute({ socketId: "other" as SocketId });
    expect(h.state.openMenu).toBe(null);
  });

  it("unfollows when clicking the already followed collaborator", () => {
    execute({ socketId: "followed" as SocketId, username: "Ann" });

    expect(onUserFollow).toHaveBeenCalledWith({
      userToFollow: { socketId: "followed", username: "Ann" },
      action: "UNFOLLOW",
    });
  });

  it("unfollows for the current user or a collaborator without socket", () => {
    execute({ socketId: "me" as SocketId, isCurrentUser: true });
    execute({ username: "ghost" });

    expect(onUserFollow).toHaveBeenCalledTimes(2);
    for (const [payload] of onUserFollow.mock.calls) {
      expect(payload.action).toBe("UNFOLLOW");
    }
  });

  it("throws when no collaborator is passed", () => {
    expect(() =>
      actionGoToCollaborator.perform(
        h.app.scene.getElementsIncludingDeleted(),
        h.state,
        null as any,
        h.app,
      ),
    ).toThrow(/collaborator should be defined/);
  });
});

describe("actionGoToCollaborator perform without anyone followed", () => {
  it("does not emit anything when unfollowing while not following", async () => {
    const onUserFollow = vi.fn();
    await render(<Excalidraw onUserFollow={onUserFollow} />);

    execute({ socketId: "me" as SocketId, isCurrentUser: true });

    expect(onUserFollow).not.toHaveBeenCalled();
  });
});

describe("actionGoToCollaborator PanelComponent", () => {
  const Panel = actionGoToCollaborator.PanelComponent!;

  beforeEach(async () => {
    await render(<Excalidraw />);
  });

  const renderPanel = (
    collaborator: Collaborator,
    options: { withName: boolean; isBeingFollowed?: boolean },
    updateData = vi.fn(),
  ) => {
    const { container } = rtlRender(
      <Panel
        elements={h.elements}
        appState={h.state}
        appProps={h.app.props}
        app={h.app}
        renderAction={() => null}
        updateData={updateData}
        data={{
          socketId: collaborator.socketId,
          collaborator,
          withName: options.withName,
          isBeingFollowed: options.isBeingFollowed ?? false,
        }}
      />,
    );
    return { container, updateData };
  };

  it("renders a named entry with follow and speaking indicators", () => {
    const collaborator: Collaborator = {
      socketId: "s1" as SocketId,
      username: "Bob",
      isInCall: true,
      isSpeaking: true,
    };
    const { container, updateData } = renderPanel(collaborator, {
      withName: true,
      isBeingFollowed: true,
    });

    const root = container.querySelector(".UserList__collaborator")!;
    expect(root).toHaveClass("is-followed", "is-speaking", "is-in-call");
    expect(
      container.querySelector(".UserList__collaborator-name"),
    ).toHaveTextContent("Bob");
    expect(
      container.querySelector(
        '[title="You\'re currently following this user"]',
      ),
    ).not.toBeNull();
    expect(
      container.querySelector('[title="User is speaking"]'),
    ).not.toBeNull();

    fireEvent.click(root);
    expect(updateData).toHaveBeenCalledWith(collaborator);
  });

  it("shows muted and in-call states", () => {
    const muted = renderPanel(
      {
        socketId: "s1" as SocketId,
        username: "M",
        isInCall: true,
        isMuted: true,
      },
      { withName: true },
    );
    expect(
      muted.container.querySelector('[title="User\'s microphone is muted"]'),
    ).not.toBeNull();

    const inCall = renderPanel(
      { socketId: "s2" as SocketId, username: "C", isInCall: true },
      { withName: true },
    );
    expect(
      inCall.container.querySelector('[title="User is in a voice call"]'),
    ).not.toBeNull();
  });

  it("marks the current user and ignores clicks on it", () => {
    const { container, updateData } = renderPanel(
      { socketId: "me" as SocketId, username: "Me", isCurrentUser: true },
      { withName: true },
    );

    const root = container.querySelector(".UserList__collaborator")!;
    expect(root).toHaveClass("is-current-user");
    expect(root).toHaveTextContent("(You)");

    fireEvent.click(root);
    expect(updateData).not.toHaveBeenCalled();
  });

  it("renders an avatar-only entry that follows on avatar click", () => {
    const collaborator: Collaborator = {
      socketId: "s1" as SocketId,
      username: "Bob",
      isInCall: true,
    };
    const { container, updateData } = renderPanel(collaborator, {
      withName: false,
    });

    expect(
      container.querySelector(".UserList__collaborator--avatar-only"),
    ).not.toBeNull();
    expect(container.querySelector(".UserList__collaborator-name")).toBeNull();
    expect(
      container.querySelector(".UserList__collaborator-status-icon"),
    ).not.toBeNull();

    fireEvent.click(container.querySelector(".Avatar")!);
    expect(updateData).toHaveBeenCalledWith(collaborator);
  });

  it("omits the status icon when not in a call", () => {
    const { container } = renderPanel(
      { socketId: "s1" as SocketId, username: "Bob" },
      { withName: false },
    );

    expect(
      container.querySelector(".UserList__collaborator-status-icon"),
    ).toBeNull();
  });
});
