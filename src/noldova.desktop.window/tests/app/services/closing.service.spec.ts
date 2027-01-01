/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { KeptText, NotificationPost, NotificationSeverity, ShellNotifications } from "@noldova/desktop.protocol";

import { WindowPartFailureException } from "../../../src/app/exceptions/window-part-failure.exception";
import { ProductName } from "../../../src/app/models/product-name";
import { TurnOffProblem } from "../../../src/app/models/turn-off-problem";
import { SaveFailure } from "../../../src/app/models/save-failure";
import { ClosingService } from "../../../src/app/services/closing.service";
import { LayoutService } from "../../../src/app/services/layout.service";
import { ModuleStatusService } from "../../../src/app/services/module-status.service";
import { ModuleHoldService } from "../../../src/app/services/module-hold.service";
import { ModuleSwitchService } from "../../../src/app/services/module-switch.service";
import { UnsavedTextsService } from "../../../src/app/services/unsaved-texts.service";
import { WindowPartHostService } from "../../../src/app/services/window-part-host.service";
import { FailureFixture } from "../../fixtures/failure.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("ClosingService", () => {
  const title = document.title;
  let bridge: PreloadBridgeFixture;
  let errors: unknown[];
  let holds: string[];
  let saves: Map<string, (() => Promise<void>)[]>;
  let saveLayoutAsync: () => Promise<void>;
  let saveLayoutForUpdateAsync: () => Promise<boolean>;

  const posts = (): unknown[] => bridge.requests.filter(t => t[0] === "desktop.postNotification").map(t => t[1]);
  const changes = (): unknown[] => bridge.requests.filter(t => t[0] === "desktop.setSetting").map(t => t[1]);
  const failed = (moduleId: string, title: string, text: string): unknown =>
    new NotificationPost(ShellNotifications.saveFailed, moduleId, title, text, NotificationSeverity.Error, null, [], null).toJson();

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    errors = [];
    holds = [];
    saves = new Map();
    saveLayoutAsync = () => Promise.resolve();
    saveLayoutForUpdateAsync = () => Promise.resolve(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } },
        { provide: WindowPartHostService, useValue: { listSaves: () => saves } },
        { provide: ModuleHoldService, useValue: { hold: (moduleId: string, moduleIds: ReadonlySet<string>) => holds.push(`hold ${moduleId}: ${[...moduleIds].join(",")}`), release: (moduleId: string) => holds.push(`release ${moduleId}`) } },
        { provide: LayoutService, useValue: { saveToCloseAsync: () => saveLayoutAsync(), saveAsync: () => saveLayoutForUpdateAsync() } },
        { provide: ModuleStatusService, useValue: { modules: () => [], nameOf: (owner: string) => `${owner[0]?.toUpperCase()}${owner.slice(1)}` } }
      ]
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    document.title = title;
    PreloadBridgeFixture.remove();
  });

  it("runs every part's save steps together with the layout save and lets Noldova Desktop Sample close once they all settle", async () => {
    const order: string[] = [];
    let release: () => void = () => undefined;
    saves.set("notes", [
      () => {
        order.push("notes 1");
        return new Promise<void>(resolve => {
          release = resolve;
        });
      },
      () => {
        order.push("notes 2");
        return Promise.resolve();
      }
    ]);
    saves.set("tasks", [() => {
      order.push("tasks");
      return Promise.resolve();
    }]);
    saveLayoutAsync = () => {
      order.push("layout");
      return Promise.resolve();
    };
    let isSettled = false;

    const saving = TestBed.inject(ClosingService).saveAsync().finally(() => {
      isSettled = true;
    });
    await Promise.resolve();
    const before = isSettled;
    release();

    expect(await saving).toEqual([]);
    expect([order, before, errors, posts()]).toEqual([["notes 1", "notes 2", "tasks", "layout"], false, [], []]);
  });

  it("names each part whose save fails and why, logging it without posting a notification, while the other parts still save", async () => {
    const full = new Error("The disk is full.");
    let isTasksSaved = false;
    saves.set("notes", [() => Promise.reject(full)]);
    saves.set("drafts", [() => {
      throw new Error("Drafts are read-only.");
    }]);
    saves.set("clock", [() => Promise.reject("offline")]);
    saves.set("tasks", [async () => {
      isTasksSaved = true;
    }]);

    const failures = await TestBed.inject(ClosingService).saveAsync();

    expect(isTasksSaved).toBe(true);
    expect(failures.map(t => `${t.title}: ${t.text}`).sort()).toEqual([
      "Clock couldn't save: offline", "Drafts couldn't save: Drafts are read-only.", "Notes couldn't save: The disk is full."
    ]);
    expect(errors.map(t => t instanceof WindowPartFailureException ? [t.moduleId, t.message, t.cause] : t).sort()).toEqual([
      ["clock", "Its window part failed to save while Noldova Desktop Sample was closing.", "offline"],
      ["drafts", "Its window part failed to save while Noldova Desktop Sample was closing.", new Error("Drafts are read-only.")],
      ["notes", "Its window part failed to save while Noldova Desktop Sample was closing.", full]
    ]);
    expect(posts()).toEqual([]);
  });

  it("keeps on the device what is still unsaved after the saves, and says which failed part loses nothing", async () => {
    const unsaved = TestBed.inject(UnsavedTextsService);
    unsaved.register("notes", () => new KeptText("plan", "Your plan", "Ship it."));
    saves.set("notes", [() => Promise.reject(new Error("The disk is full."))]);
    saves.set("tasks", [() => Promise.reject(new Error("Locked."))]);

    const failures = await TestBed.inject(ClosingService).saveAsync();

    expect(failures).toEqual([new SaveFailure("Notes couldn't save", "The disk is full.", true), new SaveFailure("Tasks couldn't save", "Locked.", false)]);
    expect(bridge.textCalls).toEqual([`keep ${JSON.stringify([{ module: "notes", text: { key: "plan", name: "Your plan", text: "Ship it.", hasFiles: false } }])} true`]);
  });

  it("lets Noldova Desktop Sample close after 4 seconds without a part that has not settled, logging it and posting a warning that names the module", async () => {
    vi.useFakeTimers();
    let finishTasks: () => void = () => undefined;
    let failDrafts: (error: Error) => void = () => undefined;
    saves.set("notes", [() => new Promise<void>(() => undefined)]);
    saves.set("tasks", [() => new Promise<void>(resolve => {
      finishTasks = resolve;
    })]);
    saves.set("drafts", [() => new Promise<void>((_, reject) => {
      failDrafts = reject;
    })]);

    const saving = TestBed.inject(ClosingService).saveAsync();
    await vi.advanceTimersByTimeAsync(3999);
    finishTasks();
    const isSettled = await Promise.race([saving.then(() => true), Promise.resolve(false)]);
    await vi.advanceTimersByTimeAsync(1);
    const failures = await saving;
    const errorsBefore = [...errors];
    const late = new Error("Too late.");
    failDrafts(late);
    await vi.advanceTimersByTimeAsync(0);

    expect([isSettled, failures, errorsBefore]).toEqual([false, [], []]);
    expect(errors.map(t => t instanceof WindowPartFailureException ? [t.moduleId, t.message, t.cause] : t))
      .toEqual([["drafts", "Its window part failed to save after Noldova Desktop Sample stopped waiting for it.", late]]);
    const unfinished = (moduleId: string, title: string): unknown => new NotificationPost(
      ShellNotifications.saveUnfinished, moduleId, title, "Noldova Desktop Sample closed after waiting 4 seconds for it.", NotificationSeverity.Warning, null, [], null).toJson();
    expect(posts()).toEqual([unfinished("notes", "Notes didn't finish saving"), unfinished("drafts", "Drafts didn't finish saving")]);
    const logged = "Its window part did not finish saving within 4 seconds while Noldova Desktop Sample was closing; Noldova Desktop Sample closed without it.";
    expect(bridge.errorsLogged).toEqual([["notes", logged], ["drafts", logged]]);
  });

  it("answers from the saves alone, without waiting for the notification it posts", async () => {
    vi.useFakeTimers();
    bridge.responses.set("desktop.postNotification", new Promise(() => undefined));
    saves.set("notes", [() => Promise.reject(new Error("The disk is full."))]);
    saves.set("tasks", [() => new Promise<void>(() => undefined)]);

    const saving = TestBed.inject(ClosingService).saveAsync();
    await vi.advanceTimersByTimeAsync(4000);
    const answer = await Promise.race([saving, Promise.resolve("waiting")]);

    expect(answer).toEqual([new SaveFailure("Notes couldn't save", "The disk is full.", false)]);
    expect(posts().length).toBe(1);
  });

  it("logs a failed layout save and a notification the runtime refuses, and still lets Noldova Desktop Sample close", async () => {
    const layoutFailure = new Error("This device has no identity, so the window's layout is not kept.");
    saveLayoutAsync = () => Promise.reject(layoutFailure);
    const refusal = { failure: { code: "Disconnected", message: "Noldova Desktop Sample is not connected to its runtime." } };
    bridge.responses.set("desktop.postNotification", refusal);
    saves.set("notes", [() => new Promise<void>(() => undefined)]);
    vi.useFakeTimers();

    const saving = TestBed.inject(ClosingService).saveAsync();
    await vi.advanceTimersByTimeAsync(4000);

    expect(await saving).toEqual([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(errors.length).toBe(2);
    expect(errors[0]).toBe(layoutFailure);
    expect(FailureFixture.of(errors[1], Error).message).toBe("Noldova Desktop Sample is not connected to its runtime.");
  });
  it("names each part that failed or did not finish saving for an update, logging them without posting notifications", async () => {
    vi.useFakeTimers();
    const full = new Error("The disk is full.");
    saves.set("notes", [() => Promise.reject(full)]);
    saves.set("tasks", [() => new Promise<void>(() => undefined)]);
    saves.set("clock", [() => Promise.resolve()]);

    const saving = TestBed.inject(ClosingService).saveForUpdateAsync();
    await vi.advanceTimersByTimeAsync(4000);

    expect(await saving).toEqual(["Notes couldn't save", "Tasks didn't finish saving"]);
    expect(errors.map(t => t instanceof WindowPartFailureException ? [t.moduleId, t.message, t.cause] : t))
      .toEqual([["notes", "Its window part failed to save while Noldova Desktop Sample was preparing to install an update.", full]]);
    expect(bridge.errorsLogged).toEqual([["tasks", "Its window part did not finish saving within 4 seconds while Noldova Desktop Sample was preparing to install an update; the update stopped."]]);
    expect(posts()).toEqual([]);
  });

  it("sends the last of a setting's changes before it lets Noldova Desktop Sample close, though the runtime has not confirmed the first", async () => {
    bridge.responses.set("desktop.setSetting", new Promise<unknown>(() => undefined));
    const switches = TestBed.inject(ModuleSwitchService);
    for (const value of [1, 2, 3])
      void switches.setAsync("clock.step", value);
    await Promise.resolve();

    const failures = await TestBed.inject(ClosingService).saveAsync();

    expect([failures, changes()]).toEqual([[], [{ name: "clock.step", value: 1 }, { name: "clock.step", value: 3 }]]);
  });

  it("keeps a setting's changes in turn when a part's save fails, since Noldova Desktop Sample stays open", async () => {
    bridge.responses.set("desktop.setSetting", new Promise<unknown>(() => undefined));
    const switches = TestBed.inject(ModuleSwitchService);
    saves.set("notes", [() => Promise.reject(new Error("The disk is full."))]);
    for (const value of [1, 2])
      void switches.setAsync("clock.step", value);
    await Promise.resolve();

    const failures = await TestBed.inject(ClosingService).saveAsync();

    expect([failures.length, changes()]).toEqual([1, [{ name: "clock.step", value: 1 }]]);
  });

  it("names nothing for an update when every part saved", async () => {
    saves.set("notes", [() => Promise.resolve()]);

    expect(await TestBed.inject(ClosingService).saveForUpdateAsync()).toEqual([]);
  });

  it("names no window before a module is turned off when only one is open, and one more window in the singular", async () => {
    saves.set("notes", [() => Promise.reject(new Error("The disk is full."))]);
    const closing = TestBed.inject(ClosingService);
    document.title = "Note 1";

    const alone = await closing.saveToTurnOffAsync("notes", new Set(["notes"]));
    bridge.moduleSaveProblems = [{ key: "b", title: "Plan", failures: [{ title: "Notes", text: "Why?", isKept: false, isSaving: false, drafts: ["1 0", "2 1"] }] }];
    const both = await closing.saveToTurnOffAsync("notes", new Set(["notes"]));
    closing.release("notes");

    expect([alone, both]).toEqual([[new TurnOffProblem("Notes couldn't save its text. The disk is full.", ["[\"\",\"Notes\"]"], true)],
      [new TurnOffProblem("Notes couldn't save its text in the window \"Note 1\" and 1 more window. The disk is full.", ["[\"\",\"Notes\"]", "[\"b\",\"1 0\"]", "[\"b\",\"2 1\"]"], true)]]);
    expect(holds).toEqual(["hold notes: notes", "hold notes: notes", "release notes"]);
  });

  it("says that a module is still saving, without a window's name when only one is open, and names a single window that doesn't answer", async () => {
    vi.useFakeTimers();
    saves.set("notes", [() => new Promise<void>(() => undefined)]);
    const closing = TestBed.inject(ClosingService);

    const alone = closing.saveToTurnOffAsync("notes", new Set(["notes"]));
    await vi.advanceTimersByTimeAsync(4000);
    saves.clear();
    bridge.moduleSaveProblems = [{ key: "b", title: "Plan", failures: [{ title: "", text: "", isKept: false, isSaving: false, drafts: ["silent after 0"] }] }];

    expect([await alone, await closing.saveToTurnOffAsync("notes", new Set(["notes"]))]).toEqual([
      [new TurnOffProblem("Notes is still saving its text.", ["[\"\",\"Notes\"]"], false)],
      [new TurnOffProblem("The window \"Plan\" doesn't answer, so Notes may not have saved its text there.", ["[\"b\",\"silent after 0\"]"], false)]
    ]);
  });

  it("names what could not save before a module is turned off and why, here and in the other windows, and each window without an answer, without posting anything", async () => {
    vi.useFakeTimers();
    const full = new Error("The disk is full");
    const order: string[] = [];
    saves.set("notes", [() => {
      order.push(...holds);
      return Promise.reject(full);
    }]);
    saves.set("tasks", [() => new Promise<void>(() => undefined)]);
    saves.set("clock", [() => Promise.resolve()]);
    saves.set("other", [() => Promise.reject(new Error("It isn't asked."))]);
    const failure = (title: string, text: string, isSaving: boolean = false): object => ({ title, text, isKept: false, isSaving, drafts: [] });
    bridge.moduleSaveProblems = [
      { key: "b", title: `Plan — ${ProductName.current}`, failures: [failure("Notes", "Why?"), failure("Clock", ""), failure("Tasks", "", true)] },
      { key: "c", title: ProductName.current, failures: [failure("Notes", "Why?"), failure("Alarm", "Is it late?")] },
      { key: "d", title: "Silent", failures: [failure("", "")] },
      { key: "f", title: "Mute", failures: [failure("", "")] },
      { key: "e", title: "Empty", failures: [] }
    ];
    document.title = `Note 1 — ${ProductName.current}`;

    const saving = TestBed.inject(ClosingService).saveToTurnOffAsync("clock", new Set(["notes", "tasks", "clock"]));
    await vi.advanceTimersByTimeAsync(4000);

    const problems = await saving;
    expect(problems.map(t => t.hasFailed)).toEqual([true, false, true, true, false]);
    expect(problems.map(t => t.text)).toEqual([
      "Notes couldn't save its text in the window \"Note 1\" and 2 more windows. The disk is full.",
      "Tasks is still saving its text in the window \"Note 1\" and 1 more window.",
      "Clock couldn't save its text in the window \"Plan\".",
      `Alarm couldn't save its text in the window "${ProductName.current}". Is it late?`,
      "The window \"Silent\" and 1 more window don't answer, so Clock may not have saved its text there."
    ]);
    expect(order).toEqual(["hold clock: notes,tasks,clock"]);
    expect(bridge.modulesSaved).toEqual(["clock: notes,tasks,clock"]);
    expect(errors.map(t => t instanceof WindowPartFailureException ? [t.moduleId, t.cause] : t)).toEqual([["notes", full]]);
    expect(bridge.errorsLogged).toEqual([["tasks", "Its window part did not finish saving within 4 seconds before a module was turned off; the person is asked."]]);
    expect(posts()).toEqual([]);
  });

  it("waits before an update for a layout that a move of tabs still holds", async () => {
    const order: string[] = [];
    let decide: () => void = () => undefined;
    saveLayoutForUpdateAsync = async () => {
      order.push("asked");
      await new Promise<void>(resolve => {
        decide = resolve;
      });
      order.push("saved");
      return true;
    };

    const saving = TestBed.inject(ClosingService).saveForUpdateAsync().finally(() => order.push("answered"));
    await vi.waitFor(() => expect(order).toEqual(["asked"]));
    decide();

    expect(await saving).toEqual([]);
    expect(order).toEqual(["asked", "saved", "answered"]);
  });

  it("saves only the named modules' parts, without the layout, and says whether none of their saves failed", async () => {
    const order: string[] = [];
    saveLayoutAsync = () => {
      order.push("layout");
      return Promise.resolve();
    };
    saves.set("notes", [() => {
      order.push("notes");
      return Promise.resolve();
    }]);
    saves.set("tasks", [() => Promise.reject(new Error("The tasks would not save."))]);
    saves.set("clock", [() => {
      order.push("clock");
      return Promise.resolve();
    }]);
    const closing = TestBed.inject(ClosingService);

    const saved = await closing.saveModulesAsync(new Set(["notes", "absent"]), t => `${t} kept`);
    const refused = await closing.saveModulesAsync(new Set(["notes", "tasks"]), t => `${t} kept`);

    expect([saved, refused]).toEqual([true, false]);
    expect(order).toEqual(["notes", "notes"]);
    expect(posts()).toEqual([failed("tasks", "Tasks kept", "The tasks would not save.")]);
    expect(errors.map(t => (t instanceof WindowPartFailureException ? t.moduleId : null))).toEqual(["tasks"]);
  });

  it("posts a failed save's error for each named module, without running a save step", () => {
    let ran = false;
    saves.set("notes", [() => {
      ran = true;
      return Promise.resolve();
    }]);

    TestBed.inject(ClosingService).reportSaveFailed(new Set(["notes", "tasks"]), t => `${t} kept`, "It kept opening views.");

    expect([ran, posts()]).toEqual([false, [failed("notes", "Notes kept", "It kept opening views."), failed("tasks", "Tasks kept", "It kept opening views.")]]);
  });
});
