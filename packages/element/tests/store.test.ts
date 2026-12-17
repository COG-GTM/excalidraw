import { arrayToMap } from "@excalidraw/common";
import { getDefaultAppState } from "@excalidraw/excalidraw/appState";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";

import type { AppState } from "@excalidraw/excalidraw/types";
import type App from "@excalidraw/excalidraw/components/App";

import { newElementWith } from "../src/mutateElement";
import {
  CaptureUpdateAction,
  DurableIncrement,
  EphemeralIncrement,
  Store,
  StoreChange,
  StoreDelta,
  StoreIncrement,
  StoreSnapshot,
  getObservedAppState,
} from "../src/store";

import type { ExcalidrawElement, SceneElementsMap } from "../src/types";

const toMap = (elements: ExcalidrawElement[]) =>
  arrayToMap(elements) as SceneElementsMap;

const appState = (overrides: Partial<AppState> = {}) =>
  ({ ...getDefaultAppState(), ...overrides } as AppState);

const rect = (id: string, x = 0) =>
  API.createElement({ type: "rectangle", id, x, index: "a0" as any });

describe("store", () => {
  describe("getObservedAppState", () => {
    it("only keeps observed keys and normalizes the selected linear element", () => {
      const observed = getObservedAppState(
        appState({
          name: "scene",
          viewBackgroundColor: "#000",
          selectedElementIds: { a: true },
          selectedLinearElement: {
            elementId: "arrow",
            isEditing: undefined,
          } as any,
        }),
      );

      expect(observed).toEqual({
        name: "scene",
        editingGroupId: null,
        viewBackgroundColor: "#000",
        selectedElementIds: { a: true },
        selectedGroupIds: {},
        croppingElementId: null,
        activeLockedId: null,
        lockedMultiSelections: {},
        selectedLinearElement: { elementId: "arrow", isEditing: false },
      });
      expect("zoom" in observed).toBe(false);
    });
  });

  describe("StoreSnapshot", () => {
    it("distinguishes the empty snapshot from created ones", () => {
      expect(StoreSnapshot.empty().isEmpty()).toBe(true);
      expect(StoreSnapshot.create(toMap([]), appState()).isEmpty()).toBeFalsy();
    });

    it("returns the same instance when nothing changed", () => {
      const element = rect("a");
      const snapshot = StoreSnapshot.create(toMap([element]), appState());

      expect(
        snapshot.maybeClone(
          CaptureUpdateAction.IMMEDIATELY,
          toMap([element]),
          appState(),
        ),
      ).toBe(snapshot);
      expect(
        snapshot.maybeClone(
          CaptureUpdateAction.IMMEDIATELY,
          undefined,
          undefined,
        ),
      ).toBe(snapshot);
    });

    it("clones only when an element version increases", () => {
      const element = rect("a");
      const snapshot = StoreSnapshot.create(toMap([element]), appState());
      const updated = newElementWith(element, { x: 50 });

      const next = snapshot.maybeClone(
        CaptureUpdateAction.IMMEDIATELY,
        toMap([updated]),
        undefined,
      );

      expect(next).not.toBe(snapshot);
      expect(next.metadata).toEqual({
        didElementsChange: true,
        didAppStateChange: false,
      });
      expect(next.elements.get("a")).toEqual(updated);
      expect(next.elements.get("a")).not.toBe(updated);

      const stale = { ...updated, version: element.version };
      expect(
        snapshot.maybeClone(
          CaptureUpdateAction.IMMEDIATELY,
          toMap([stale]),
          undefined,
        ),
      ).toBe(snapshot);
    });

    it("marks removed elements as deleted", () => {
      const a = rect("a");
      const b = rect("b", 200);
      const snapshot = StoreSnapshot.create(toMap([a, b]), appState());

      const next = snapshot.maybeClone(
        CaptureUpdateAction.IMMEDIATELY,
        toMap([a]),
        undefined,
      );

      expect(next.elements.get("b")?.isDeleted).toBe(true);
      expect(next.elements.get("a")).toBe(a);
    });

    it("ignores uninitialized image elements", () => {
      const snapshot = StoreSnapshot.create(toMap([]), appState());
      const image = API.createElement({ type: "image", id: "img" });
      expect(
        snapshot.maybeClone(
          CaptureUpdateAction.IMMEDIATELY,
          toMap([image]),
          undefined,
        ),
      ).toBe(snapshot);
    });

    it("detects observed app state changes but ignores unobserved ones", () => {
      const snapshot = StoreSnapshot.create(toMap([]), appState());

      expect(
        snapshot.maybeClone(
          CaptureUpdateAction.IMMEDIATELY,
          undefined,
          appState({ zoom: { value: 2 as any } }),
        ),
      ).toBe(snapshot);

      const next = snapshot.maybeClone(
        CaptureUpdateAction.IMMEDIATELY,
        undefined,
        appState({ viewBackgroundColor: "#123456" }),
      );
      expect(next.metadata.didAppStateChange).toBe(true);
      expect(next.appState.viewBackgroundColor).toBe("#123456");
    });

    it("skips repeated eventual changes with the same hash", () => {
      const element = rect("a");
      const snapshot = StoreSnapshot.create(toMap([]), appState());

      const first = snapshot.maybeClone(
        CaptureUpdateAction.EVENTUALLY,
        toMap([element]),
        undefined,
      );
      expect(first).not.toBe(snapshot);
      expect(
        snapshot.maybeClone(
          CaptureUpdateAction.EVENTUALLY,
          toMap([element]),
          undefined,
        ),
      ).toBe(snapshot);
    });

    it("reports changed elements and app state between snapshots", () => {
      const a = rect("a");
      const b = rect("b", 200);
      const prev = StoreSnapshot.create(toMap([a, b]), appState());
      const nextA = newElementWith(a, { x: 10 });
      const next = StoreSnapshot.create(
        toMap([nextA]),
        appState({ name: "renamed" }),
      );

      const change = StoreChange.create(prev, next);

      expect(Object.keys(change.elements).sort()).toEqual(["a", "b"]);
      expect(change.elements.a).toBe(nextA);
      expect(change.elements.b.isDeleted).toBe(true);
      expect(change.appState).toEqual({ name: "renamed" });
    });

    it("applies a change on top of the snapshot", () => {
      const a = rect("a");
      const snapshot = StoreSnapshot.create(toMap([a]), appState());
      const b = rect("b", 200);
      const change = StoreChange.create(
        snapshot,
        StoreSnapshot.create(toMap([a, b]), appState({ name: "x" })),
      );

      const next = snapshot.applyChange(change);

      expect([...next.elements.keys()]).toEqual(["a", "b"]);
      expect(next.appState.name).toBe("x");
      expect(next.metadata).toEqual({
        didElementsChange: true,
        didAppStateChange: true,
      });
    });
  });

  describe("StoreDelta", () => {
    it("is empty when the snapshots have no changes", () => {
      const snapshot = StoreSnapshot.create(toMap([rect("a")]), appState());
      expect(StoreDelta.calculate(snapshot, snapshot).isEmpty()).toBe(true);
      expect(StoreDelta.empty().isEmpty()).toBe(true);
    });

    it("captures added elements and can be inverted, applied and squashed", () => {
      const prev = StoreSnapshot.empty();
      const element = rect("a");
      const next = prev.maybeClone(
        CaptureUpdateAction.IMMEDIATELY,
        toMap([element]),
        undefined,
      );

      const delta = StoreDelta.calculate(prev, next);
      expect(delta.isEmpty()).toBe(false);
      expect(Object.keys(delta.elements.added)).toEqual(["a"]);

      const inverse = StoreDelta.inverse(delta);
      expect(Object.keys(inverse.elements.removed)).toEqual(["a"]);

      const [elements] = StoreDelta.applyTo(delta, toMap([]), appState());
      expect(elements.get("a")?.x).toBe(element.x);
      expect(elements.get("a")?.isDeleted).toBe(false);

      const squashed = StoreDelta.squash(delta, StoreDelta.empty());
      expect(Object.keys(squashed.elements.added)).toEqual(["a"]);
    });

    it("round-trips through restore and load", () => {
      const delta = StoreDelta.calculate(
        StoreSnapshot.empty(),
        StoreSnapshot.empty().maybeClone(
          CaptureUpdateAction.IMMEDIATELY,
          toMap([rect("a")]),
          undefined,
        ),
      );
      const dto = JSON.parse(JSON.stringify(delta));

      const restored = StoreDelta.restore(dto);
      const loaded = StoreDelta.load(dto);

      for (const result of [restored, loaded]) {
        expect(result.id).toBe(delta.id);
        expect(Object.keys(result.elements.added)).toEqual(["a"]);
      }
    });
  });

  describe("Store", () => {
    const createStore = () => new Store({} as App);

    it("emits a durable increment and updates the snapshot on capture", () => {
      const store = createStore();
      const durable = vi.fn();
      const any = vi.fn();
      store.onDurableIncrementEmitter.on(durable);
      store.onStoreIncrementEmitter.on(any);

      store.scheduleCapture();
      store.commit(toMap([rect("a")]), appState());

      expect(durable).toHaveBeenCalledTimes(1);
      const increment = durable.mock.calls[0][0];
      expect(increment).toBeInstanceOf(DurableIncrement);
      expect(StoreIncrement.isDurable(increment)).toBe(true);
      expect(Object.keys(increment.change.elements)).toEqual(["a"]);
      expect(any).toHaveBeenCalledWith(increment);
      expect(store.snapshot.elements.has("a")).toBe(true);
    });

    it("emits ephemeral increments for NEVER and updates the snapshot", () => {
      const store = createStore();
      const listener = vi.fn();
      store.onStoreIncrementEmitter.on(listener);

      store.scheduleAction(CaptureUpdateAction.NEVER);
      store.commit(toMap([rect("a")]), appState());

      const increment = listener.mock.calls[0][0];
      expect(increment).toBeInstanceOf(EphemeralIncrement);
      expect(StoreIncrement.isEphemeral(increment)).toBe(true);
      expect(store.snapshot.elements.has("a")).toBe(true);
    });

    it("emits ephemeral increments by default without updating the snapshot", () => {
      const store = createStore();
      const listener = vi.fn();
      store.onStoreIncrementEmitter.on(listener);

      store.commit(toMap([rect("a")]), appState());

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener.mock.calls[0][0]).toBeInstanceOf(EphemeralIncrement);
      expect(store.snapshot.isEmpty()).toBe(true);
    });

    it("does nothing for eventual updates when nobody listens", () => {
      const store = createStore();
      const durable = vi.fn();
      store.onDurableIncrementEmitter.on(durable);

      store.commit(toMap([rect("a")]), appState());

      expect(durable).not.toHaveBeenCalled();
      expect(store.snapshot.isEmpty()).toBe(true);

      const listener = vi.fn();
      store.onStoreIncrementEmitter.on(listener);
      store.commit(toMap([rect("a")]), appState());

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener.mock.calls[0][0].change.elements.a).toBeDefined();
    });

    it("prefers capture over other scheduled actions", () => {
      const store = createStore();
      const durable = vi.fn();
      store.onDurableIncrementEmitter.on(durable);

      store.scheduleAction(CaptureUpdateAction.NEVER);
      store.scheduleAction(CaptureUpdateAction.EVENTUALLY);
      store.scheduleCapture();
      store.commit(toMap([rect("a")]), appState());

      expect(durable).toHaveBeenCalledTimes(1);
    });

    it("runs scheduled micro actions with a precomputed change", () => {
      const store = createStore();
      const durable = vi.fn();
      store.onDurableIncrementEmitter.on(durable);

      const next = StoreSnapshot.empty().maybeClone(
        CaptureUpdateAction.IMMEDIATELY,
        toMap([rect("a")]),
        undefined,
      );
      const change = StoreChange.create(StoreSnapshot.empty(), next);
      const delta = StoreDelta.calculate(StoreSnapshot.empty(), next);

      store.scheduleMicroAction({
        action: CaptureUpdateAction.IMMEDIATELY,
        change,
        delta,
      });
      store.commit(undefined, undefined);

      expect(durable).toHaveBeenCalledTimes(1);
      expect(durable.mock.calls[0][0].delta).toBe(delta);
      expect(store.snapshot.elements.has("a")).toBe(true);
    });

    it("clears the snapshot", () => {
      const store = createStore();
      store.scheduleCapture();
      store.commit(toMap([rect("a")]), appState());
      expect(store.snapshot.isEmpty()).toBeFalsy();

      store.clear();
      expect(store.snapshot.isEmpty()).toBe(true);
    });
  });
});
