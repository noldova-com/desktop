/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { LiveAnnouncer } from "@angular/cdk/a11y";
import { ErrorHandler, type WritableSignal, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { Notification, NotificationPost, NotificationSeverity, NotificationState, QualifiedName } from "@noldova/desktop.protocol";

import type { IWindowPart } from "../../../src/app/interfaces/i-window-part";
import type { IWindowPartContext } from "../../../src/app/interfaces/i-window-part-context";
import { BuildTokens } from "../../../src/app/models/build-tokens";
import { WindowPartSource } from "../../../src/app/models/window-part-source";
import { MomentaryNotificationService } from "../../../src/app/services/momentary-notification.service";
import { NotificationService } from "../../../src/app/services/notification.service";
import { ToastService } from "../../../src/app/services/toast.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

class FakeNotificationService {
  public readonly stateValue: WritableSignal<NotificationState> = signal(new NotificationState([], false, [], 0));
  public readonly firstReadValue: WritableSignal<NotificationState | null> = signal(null);
  public readonly state = this.stateValue.asReadonly();
  public readonly firstRead = this.firstReadValue.asReadonly();
}

describe("ToastService", () => {
  let notifications: FakeNotificationService;
  let isFocused: boolean;

  const notification = (
    id: number,
    kind: string,
    options: Partial<{ sequence: number; severity: NotificationSeverity; text: string; progress: number | typeof NotificationPost.indeterminate; isRead: boolean }> = {}): Notification =>
    new Notification(String(id), options.sequence ?? id, new NotificationPost(
      QualifiedName.parse(kind), null, `Title ${id}`, options.text ?? null, options.severity ?? NotificationSeverity.Info, null, [], options.progress ?? null),
    "2026-10-03T08:00:00.000Z", options.isRead ?? false);
  const latest = (list: readonly Notification[]): number => Math.max(0, ...list.map(t => t.sequence));

  function start(...existing: Notification[]): ToastService {
    const state = new NotificationState(existing, false, [], latest(existing));
    notifications.stateValue.set(state);
    notifications.firstReadValue.set(state);
    const service = TestBed.inject(ToastService);
    TestBed.tick();
    return service;
  }

  function post(isQuiet: boolean, ...list: Notification[]): void {
    notifications.stateValue.set(new NotificationState(list, isQuiet, [], latest(list)));
    TestBed.tick();
  }

  const shown = (service: ToastService): number[] => service.toasts().map(t => Number(t.id));

  beforeEach(() => {
    vi.useFakeTimers();
    notifications = new FakeNotificationService();
    isFocused = true;
    vi.spyOn(document, "hasFocus").mockImplementation(() => isFocused);
    TestBed.configureTestingModule({ providers: [{ provide: NotificationService, useValue: notifications }] });
  });

  afterEach(() => {
    if (vi.isFakeTimers())
      vi.runOnlyPendingTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("toasts only what has a higher sequence than the first read and announces it, errors assertively", () => {
    const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), "announce").mockResolvedValue();
    const service = start(notification(1, "clock.alarm"));

    post(false, notification(2, "notes.saved", { text: "Plan.md" }), notification(1, "clock.alarm"));
    post(false, notification(3, "notes.failed", { severity: NotificationSeverity.Error, text: "The disk is full." }), notification(2, "notes.saved", { text: "Plan.md" }), notification(1, "clock.alarm"));

    expect(shown(service)).toEqual([2, 3]);
    expect(announce.mock.calls).toEqual([["Title 2. Plan.md", "polite"], ["Title 3. The disk is full.", "assertive"]]);
  });

  it("announces the toasts one update shows in one announcement, assertively when any of them is an error", () => {
    const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), "announce").mockResolvedValue();
    const service = start(notification(1, "clock.alarm"));

    post(false, notification(3, "notes.saved"), notification(2, "notes.failed", { severity: NotificationSeverity.Error, text: "The disk is full" }), notification(1, "clock.alarm"));

    expect(shown(service)).toEqual([2, 3]);
    expect(announce.mock.calls).toEqual([["Title 2. The disk is full. Title 3", "assertive"]]);
  });

  it("waits for the first read, then toasts only what follows it, even when it saw newer state first", () => {
    const service = TestBed.inject(ToastService);
    post(false, notification(2, "notes.saved"), notification(1, "clock.alarm"));
    post(false, notification(3, "notes.moved"), notification(2, "notes.saved"), notification(1, "clock.alarm"));

    notifications.firstReadValue.set(new NotificationState([notification(2, "notes.saved"), notification(1, "clock.alarm")], false, [], 2));
    TestBed.tick();

    expect(shown(service)).toEqual([3]);
  });

  it("counts from a new first read after the runtime restarts its sequence", () => {
    const service = start(notification(4, "clock.alarm", { severity: NotificationSeverity.Warning }));

    notifications.firstReadValue.set(new NotificationState([], false, [], 0));
    post(false);
    post(false, notification(1, "notes.saved", { severity: NotificationSeverity.Warning }));

    expect(shown(service)).toEqual([1]);
  });

  it("toasts nothing while the window is not focused, Do not disturb is on or the notification was read", () => {
    const service = start();

    isFocused = false;
    post(false, notification(1, "clock.alarm"));
    isFocused = true;
    post(true, notification(2, "notes.saved"), notification(1, "clock.alarm"));
    post(false, notification(3, "notes.read", { isRead: true }), notification(2, "notes.saved"), notification(1, "clock.alarm"));

    expect(shown(service)).toEqual([]);
  });

  it("toasts nothing from a muted module and still toasts the others", () => {
    const service = start();

    notifications.stateValue.set(new NotificationState([notification(2, "notes.saved"), notification(1, "clock.alarm")], false, ["clock"], 2));
    TestBed.tick();

    expect(shown(service)).toEqual([2]);
  });

  it("toasts at most one notification of a kind every five seconds", () => {
    const service = start();

    const first = notification(1, "clock.alarm");
    post(false, first);
    vi.advanceTimersByTime(4_999);
    const second = notification(2, "clock.alarm");
    post(false, second, first);
    vi.advanceTimersByTime(1);
    post(false, notification(3, "clock.alarm"), second, first);

    expect(shown(service)).toEqual([1, 3]);
  });

  it("shows at most three, queues the rest, and shows the next when one closes, skipping one that is gone", () => {
    const service = start();
    const list = [5, 4, 3, 2, 1].map(t => notification(t, `notes.kind${t}`, { severity: NotificationSeverity.Warning }));

    post(false, ...list);
    const firstThree = shown(service);
    notifications.stateValue.set(new NotificationState(list.filter(t => t.id !== "4"), false, [], 5));
    service.close("1");
    TestBed.tick();

    expect(firstThree).toEqual([1, 2, 3]);
    expect(shown(service)).toEqual([2, 3, 5]);
  });

  it("closes information and success after eight seconds, paused while hovered, and keeps warnings, errors and work in progress", () => {
    const service = start();
    post(false,
      notification(4, "clock.sync", { progress: 0.5 }),
      notification(3, "notes.failed", { severity: NotificationSeverity.Error }),
      notification(2, "notes.saved", { severity: NotificationSeverity.Success }),
      notification(1, "clock.alarm"));
    service.close("4");
    post(false, notification(4, "clock.sync", { progress: 0.5 }), notification(3, "notes.failed", { severity: NotificationSeverity.Error }), notification(2, "notes.saved", { severity: NotificationSeverity.Success }));

    vi.advanceTimersByTime(3_000);
    service.pause("1");
    service.pause("1");
    vi.advanceTimersByTime(10_000);
    const whilePaused = shown(service);
    service.resume("1");
    service.resume("1");
    vi.advanceTimersByTime(4_999);
    const beforeEnd = shown(service);
    vi.advanceTimersByTime(1);

    expect(whilePaused).toEqual([3]);
    expect(beforeEnd).toEqual([3]);
    expect(shown(service)).toEqual([3]);
  });

  it("closes work in progress eight seconds after it finishes, toasts a re-post again and drops a dismissed one", () => {
    const service = start();
    post(false, notification(1, "clock.sync", { progress: NotificationPost.indeterminate }));
    vi.advanceTimersByTime(20_000);
    const working = shown(service);

    post(false, notification(1, "clock.sync", { progress: 1 }));
    vi.advanceTimersByTime(8_000);
    const finished = shown(service);
    vi.advanceTimersByTime(5_000);
    post(false, notification(1, "clock.sync", { sequence: 2, severity: NotificationSeverity.Warning }));
    const reposted = shown(service);
    post(false);

    expect([working, finished, reposted]).toEqual([[1], [], [1]]);
    expect(shown(service)).toEqual([]);
  });

  it.each([
    { how: "read", state: (list: readonly Notification[]) => new NotificationState(list, false, [], 5) },
    { how: "kept back by Do not disturb", state: (list: readonly Notification[]) => new NotificationState(list, true, [], 5) },
    { how: "from a module muted meanwhile", state: (list: readonly Notification[]) => new NotificationState(list, false, ["clock"], 5) }
  ])("shows and announces no waiting notification that is $how by the time there is room", ({ how, state }) => {
    const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), "announce").mockResolvedValue();
    const service = start();
    const warning = { severity: NotificationSeverity.Warning };
    const visible = [3, 2, 1].map(t => notification(t, `notes.kind${t}`, warning));
    post(false, notification(4, "clock.alarm", warning), ...visible);
    announce.mockClear();

    notifications.stateValue.set(state([notification(4, "clock.alarm", { ...warning, isRead: how === "read" }), ...visible]));
    TestBed.tick();
    service.close("1");

    expect(shown(service)).toEqual([2, 3]);
    expect(announce).not.toHaveBeenCalled();
  });

  it.each([
    { what: "a warning", options: { severity: NotificationSeverity.Warning } },
    { what: "an error", options: { severity: NotificationSeverity.Error } },
    { what: "work in progress", options: { progress: 0.5 } }
  ])("keeps $what that replaces information shown almost eight seconds", ({ options }) => {
    const service = start();
    post(false, notification(1, "clock.sync"));
    vi.advanceTimersByTime(7_900);

    post(false, notification(1, "clock.sync", { sequence: 2, ...options }));
    vi.advanceTimersByTime(60_000);

    expect(shown(service)).toEqual([1]);
  });

  it("gives information that replaces information eight seconds of its own, and an update of it none", () => {
    const service = start();
    post(false, notification(1, "clock.sync"));
    vi.advanceTimersByTime(7_000);

    post(false, notification(1, "clock.sync", { sequence: 2 }));
    vi.advanceTimersByTime(7_000);
    post(false, notification(1, "clock.sync", { sequence: 2, text: "Almost done" }));
    vi.advanceTimersByTime(999);
    const beforeEnd = shown(service);
    vi.advanceTimersByTime(1);

    expect([beforeEnd, shown(service)]).toEqual([[1], []]);
  });

  it("starts no time under the pointer for work that finishes there, and all of it once the pointer leaves", () => {
    const service = start();
    post(false, notification(1, "clock.sync", { progress: 0.5 }));
    service.pause("1");

    post(false, notification(1, "clock.sync", { progress: 1 }));
    vi.advanceTimersByTime(60_000);
    const underPointer = shown(service);
    service.resume("1");
    vi.advanceTimersByTime(7_999);
    const beforeEnd = shown(service);
    vi.advanceTimersByTime(1);

    expect([underPointer, beforeEnd, shown(service)]).toEqual([[1], [1], []]);
  });

  it("clears its timers when the window goes away", () => {
    const service = start();
    post(false, notification(1, "clock.alarm"));

    TestBed.resetTestingModule();

    expect(vi.getTimerCount()).toBe(0);
    expect(shown(service)).toEqual([1]);
  });
});

describe("ToastService with notifications shown only for the moment", () => {
  let notifications: FakeNotificationService;
  let momentary: MomentaryNotificationService;
  let service: ToastService;

  const warning = (id: number): Notification =>
    new Notification(String(id), id, new NotificationPost(
      QualifiedName.parse(`notes.kind${id}`), null, `Warning ${id}`, null, NotificationSeverity.Warning, null, [], null),
    "2026-10-03T08:00:00.000Z", false);
  const titles = (): readonly string[] => service.toasts().map(t => t.post.title);

  function show(title: string, options: Partial<{ severity: NotificationSeverity; progress: number }> = {}): () => void {
    const close = momentary.show(new NotificationPost(
      QualifiedName.parse("notes.archived"), "archived", title, null, options.severity ?? NotificationSeverity.Info, null, [], options.progress ?? null));
    TestBed.tick();
    return close;
  }

  function setState(list: readonly Notification[], isQuiet: boolean = false, muted: readonly string[] = []): void {
    notifications.stateValue.set(new NotificationState(list, isQuiet, muted, list.length));
    TestBed.tick();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    notifications = new FakeNotificationService();
    notifications.firstReadValue.set(notifications.stateValue());
    TestBed.configureTestingModule({ providers: [{ provide: NotificationService, useValue: notifications }] });
    momentary = TestBed.inject(MomentaryNotificationService);
    service = TestBed.inject(ToastService);
    TestBed.tick();
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([
    { what: "information", options: {} },
    { what: "a warning", options: { severity: NotificationSeverity.Warning } },
    { what: "an error", options: { severity: NotificationSeverity.Error } },
    { what: "work in progress", options: { progress: 0.5 } }
  ])("closes $what after eight seconds, and nothing of it stays", ({ options }) => {
    show("Archived", options);
    vi.advanceTimersByTime(7_999);
    const beforeEnd = titles();
    vi.advanceTimersByTime(1);

    expect([beforeEnd, titles(), momentary.notifications()]).toEqual([["Archived"], [], []]);
  });

  it("stays while the pointer or the keyboard is on it, also when another takes its place there", () => {
    show("Archived first");
    const id = service.toasts()[0]?.id ?? String.empty;
    vi.advanceTimersByTime(5_000);
    service.pause(id);
    vi.advanceTimersByTime(60_000);
    show("Archived second");
    vi.advanceTimersByTime(60_000);
    const held = titles();
    service.resume(id);
    vi.advanceTimersByTime(7_999);
    const beforeEnd = titles();
    vi.advanceTimersByTime(1);

    expect([held, beforeEnd, titles()]).toEqual([["Archived second"], ["Archived second"], []]);
  });

  it("shows and announces the next of the same kind and key at once, with eight seconds of its own", () => {
    const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), "announce").mockResolvedValue();
    show("Archived first");
    vi.advanceTimersByTime(1_000);
    show("Archived second");
    const replaced = titles();
    vi.advanceTimersByTime(7_999);
    const beforeEnd = titles();
    vi.advanceTimersByTime(1);

    expect([replaced, beforeEnd, titles()]).toEqual([["Archived second"], ["Archived second"], []]);
    expect(announce.mock.calls).toEqual([["Archived first", "polite"], ["Archived second", "polite"]]);
  });

  it("shows one again right after the person closed the last, within the seconds between two of a kind", () => {
    show("Archived first");
    service.close(service.toasts()[0]?.id ?? String.empty);
    const closed = [titles(), momentary.notifications()];
    show("Archived second");

    expect([closed, titles()]).toEqual([[[], []], ["Archived second"]]);
  });

  it.each([
    { how: "the person closes", isTimer: false },
    { how: "the time ends", isTimer: true }
  ])("shows the next for eight seconds of its own when it comes just before $how the last", ({ isTimer }) => {
    const second = new NotificationPost(QualifiedName.parse("notes.archived"), "archived", "Archived second", null, NotificationSeverity.Info, null, [], null);
    setTimeout(() => {
      momentary.show(second);
      if (!isTimer)
        service.close(service.toasts()[0]?.id ?? String.empty);
    }, isTimer ? 8_000 : 4_000);
    show("Archived first");
    vi.advanceTimersByTime(isTimer ? 8_000 : 4_000);
    TestBed.tick();
    const after = titles();
    vi.advanceTimersByTime(7_999);
    const beforeEnd = titles();
    vi.advanceTimersByTime(1);

    expect([after, beforeEnd, titles()]).toEqual([["Archived second"], ["Archived second"], []]);
  });

  it("stays held under the pointer when the next comes just before its button closes it", () => {
    show("Archived");
    const id = service.toasts()[0]?.id ?? String.empty;
    service.pause(id);
    momentary.show(new NotificationPost(QualifiedName.parse("notes.archived"), "archived", "Restored", null, NotificationSeverity.Info, null, [], null));
    service.close(id);
    TestBed.tick();
    vi.advanceTimersByTime(60_000);
    const held = titles();
    service.resume(id);
    vi.advanceTimersByTime(7_999);
    const beforeEnd = titles();
    vi.advanceTimersByTime(1);

    expect([held, beforeEnd, titles()]).toEqual([["Restored"], ["Restored"], []]);
  });

  it("shows the next of the oldest's kind and key in a place of its own when another takes the oldest's place at the same time", () => {
    show("Archived first");
    setState([warning(2), warning(1)]);
    const three = titles();
    for (const [key, title] of [["deleted", "Deleted"], ["archived", "Archived second"]] as const)
      momentary.show(new NotificationPost(QualifiedName.parse("notes.archived"), key, title, null, NotificationSeverity.Info, null, [], null));
    TestBed.tick();

    expect(three).toEqual(["Archived first", "Warning 1", "Warning 2"]);
    expect(titles()).toEqual(["Warning 2", "Deleted", "Archived second"]);
    expect(momentary.notifications().map(t => t.post.title)).toEqual(["Deleted", "Archived second"]);
  });

  it("goes away when the part that showed it closes it", () => {
    const close = show("Archived");
    close();
    TestBed.tick();

    expect(titles()).toEqual([]);
  });

  it("shows while the window is not focused", () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    show("Archived");

    expect(titles()).toEqual(["Archived"]);
  });

  it.each([
    { how: "Do not disturb is on", isQuiet: true, muted: [] },
    { how: "its module is muted", isQuiet: false, muted: ["notes"] }
  ])("drops it while $how, with the one whose place it takes, and doesn't show it later", ({ isQuiet, muted }) => {
    show("Archived first");
    const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), "announce").mockResolvedValue();
    setState([], isQuiet, muted);
    show("Archived second");
    const second = titles();
    show("Archived third");
    setState([]);

    expect([second, titles(), momentary.notifications()]).toEqual([[], [], []]);
    expect(announce).not.toHaveBeenCalled();
  });

  it("takes the place of the oldest toast that isn't held when three stand, and lets a waiting one in once it closes", () => {
    setState([4, 3, 2, 1].map(warning));
    service.pause("1");
    show("Archived");
    const withThree = titles();
    vi.advanceTimersByTime(8_000);

    expect([withThree, titles()]).toEqual([["Warning 1", "Warning 3", "Archived"], ["Warning 1", "Warning 3", "Warning 4"]]);
  });

  it("changes nothing of the toasts of the list, whose next one still shows", () => {
    show("Archived first");
    show("Archived second");
    show("Archived third");
    setState([warning(1)]);

    expect(titles()).toEqual(["Archived third", "Warning 1"]);
  });
});

describe("ToastService with the window parts", () => {
  const wire = (id: number, title: string): object => ({ id: String(id), sequence: id, post: { kind: "notes.saved", title, severity: "Warning", actions: [] }, postedAt: "2026-10-03T08:00:00.000Z", isRead: false });

  afterEach(() => {
    PreloadBridgeFixture.remove();
    vi.restoreAllMocks();
  });

  it("toasts nothing a part posted without awaiting while it activated, and toasts what is posted after the first read", async () => {
    const bridge = PreloadBridgeFixture.install();
    const errors: unknown[] = [];
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    let answerPost: (value: unknown) => void = () => undefined;
    bridge.responses.set("desktop.modules", { payload: { modules: [{ id: "notes", version: "0.0.1", displayName: "Notes", description: "Keeps notes.", dependencies: [], contributes: {}, state: "Active" }] } });
    bridge.responses.set("desktop.postNotification", new Promise(resolve => {
      answerPost = resolve;
    }));
    let isActivated = false;
    const part: IWindowPart = {
      moduleId: "notes",
      activateAsync: (context: IWindowPartContext) => {
        void context.postNotificationAsync(new NotificationPost(QualifiedName.parse("notes.saved"), null, "Early", null, NotificationSeverity.Warning, null, [], null));
        isActivated = true;
        return Promise.resolve();
      },
      reconnectAsync: () => Promise.resolve(false),
      deactivateAsync: () => Promise.resolve()
    };
    const source = new WindowPartSource("notes", [], [], [], [], [], [], ["notes.saved"], () => Promise.resolve(part));
    TestBed.configureTestingModule({
      providers: [{ provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } }, { provide: BuildTokens.sources, useValue: [source] }]
    });
    const service = TestBed.inject(ToastService);
    TestBed.tick();
    await vi.waitFor(() => expect(isActivated).toBe(true));

    bridge.responses.set("desktop.notifications", { payload: { notifications: [wire(1, "Early")], isDoNotDisturb: false, mutedModules: [], sequence: 1 } });
    bridge.publishEvent("desktop.notifications", { notifications: [wire(1, "Early")], isDoNotDisturb: false, mutedModules: [], sequence: 1 });
    const readsBeforeAnswer = bridge.requests.filter(t => t[0] === "desktop.notifications").length;
    answerPost({ payload: { id: "1" } });
    await vi.waitFor(() => {
      TestBed.tick();
      expect(TestBed.inject(NotificationService).firstRead()?.sequence).toBe(1);
    });
    bridge.publishEvent("desktop.notifications", { notifications: [wire(2, "Later"), wire(1, "Early")], isDoNotDisturb: false, mutedModules: [], sequence: 2 });
    TestBed.tick();

    expect(readsBeforeAnswer).toBe(0);
    expect(errors).toEqual([]);
    expect(service.toasts().map(t => t.post.title)).toEqual(["Later"]);
  });
});
