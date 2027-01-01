/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type WritableSignal, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { ModuleState, ModuleStatus, QualifiedName, SettingDefinition, SettingLocality, SettingType } from "@noldova/desktop.protocol";

import { Confirmation } from "../../../src/app/models/confirmation";
import { ModuleSwitchTokens } from "../../../src/app/models/module-switch-tokens";
import { TurnOffProblem } from "../../../src/app/models/turn-off-problem";
import { ConfirmationService } from "../../../src/app/services/confirmation.service";
import { ModuleStatusService } from "../../../src/app/services/module-status.service";
import { ModuleSwitchService } from "../../../src/app/services/module-switch.service";
import { SettingsService } from "../../../src/app/services/settings.service";
import { Resources } from "../../../src/resources";

describe("ModuleSwitchService", () => {
  const problem = (text: string): TurnOffProblem => new TurnOffProblem(text, true);
  let calls: string[];
  let holds: string[];
  let atSend: string[];
  let problems: readonly TurnOffProblem[];
  let unchanged: boolean[];
  let saving: Promise<void>;
  let confirming: Promise<void>;
  let isOn: WritableSignal<boolean>;

  const status = (id: string, dependencies: readonly string[], switchSetting: string | null = null): ModuleStatus =>
    new ModuleStatus(id, "0.0.1", id, `${id} for the specs.`, dependencies, new Map(), ModuleState.Active, null, null, [], switchSetting);
  const define = (name: string, defaultValue: boolean): SettingDefinition =>
    new SettingDefinition(QualifiedName.parse(name), "Clock", "Turns the clock on.", SettingType.boolean(), defaultValue, SettingLocality.Shared, [], "Clock", "Clock");

  beforeEach(() => {
    calls = [];
    holds = [];
    atSend = [];
    problems = [];
    unchanged = [];
    saving = Promise.resolve();
    confirming = Promise.resolve();
    isOn = signal(true);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SettingsService, useValue: {
            read: (name: string): JsonValue => name !== "clock.enabled" || isOn(),
            setAsync: (name: string, value: JsonValue): Promise<void> => {
              calls.push(`set ${name} ${JSON.stringify(value)}`);
              atSend.push(`${name}: ${holds.join(",")}`);
              return confirming;
            },
            resetAsync: (name: string): Promise<void> => {
              calls.push(`reset ${name}`);
              return Promise.resolve();
            }
          }
        },
        {
          provide: ModuleSwitchTokens.saver, useValue: {
            saveToTurnOffAsync: async (moduleId: string, moduleIds: ReadonlySet<string>): Promise<readonly TurnOffProblem[]> => {
              calls.push(`save ${[...moduleIds].join(",")} for ${moduleId}`);
              holds.push(moduleId);
              await saving;
              return problems;
            },
            isUnchangedAsync: (): Promise<boolean> => Promise.resolve(unchanged.shift() ?? true),
            release: (moduleId: string): void => {
              holds = holds.filter(t => t !== moduleId);
            },
            reportSaveFailed: (moduleIds: ReadonlySet<string>, formatFailed: (moduleName: string) => string, text: string): void => {
              calls.push(`report ${[...moduleIds].join(",")}: ${formatFailed("Clock")}: ${text}`);
            }
          }
        }
      ]
    });
    TestBed.inject(ModuleStatusService).set([
      status("clock", [], "clock.enabled"),
      status("alarm", ["clock"]),
      status("snooze", ["alarm"], "snooze.enabled"),
      status("notes", [])
    ]);
  });

  it("saves a module and every module that needs it before it writes false to the module's switch", async () => {
    const switches = TestBed.inject(ModuleSwitchService);

    await switches.setAsync("clock.enabled", false);

    expect(calls).toEqual(["save clock,alarm,snooze for clock", "set clock.enabled false"]);
  });

  it("asks once when a save fails, naming each problem, without input from before the save until the answer, and turns the module off only when the person says so", async () => {
    const switches = TestBed.inject(ModuleSwitchService);
    const confirmations = TestBed.inject(ConfirmationService);
    problems = [problem("Clock couldn't save its text. The disk is full."), problem("Alarm couldn't save its text in the window \"Plan\".")];

    for (const isConfirmed of [false, true]) {
      const off = switches.setAsync("clock.enabled", false);
      await vi.waitFor(() => expect(confirmations.question()).not.toBeNull());
      expect(confirmations.question()).toEqual(new Confirmation("Turn off clock?",
        "Clock couldn't save its text. The disk is full. Alarm couldn't save its text in the window \"Plan\". If you turn it off anyway, that text can be lost.", "Turn off anyway", true));
      expect([calls.filter(t => t.startsWith("set ")), holds]).toEqual([[], ["clock"]]);
      confirmations.answer(isConfirmed);
      await off;
    }

    expect(calls).toEqual(["save clock,alarm,snooze for clock", "save clock,alarm,snooze for clock", "set clock.enabled false"]);
    expect([atSend, holds]).toEqual([["clock.enabled: clock"], []]);
  });

  it.each([
    ["no module asked", []],
    ["the person said yes to what was named", [problem("Clock couldn't save its text in the window \"Note 1\".")]]
  ])("stays on without a second save or question when a text began since a window saved and %s, and turns off when asked again", async (_, found) => {
    const switches = TestBed.inject(ModuleSwitchService);
    const confirmations = TestBed.inject(ConfirmationService);
    const turnOffAsync = async (): Promise<void> => {
      const off = switches.setAsync("clock.enabled", false);
      if (found.length > 0) {
        await vi.waitFor(() => expect(confirmations.question()).not.toBeNull());
        confirmations.answer(true);
      }
      await off;
    };
    problems = found;
    unchanged = [false];

    await turnOffAsync();
    const late = [calls.splice(0), [...holds], confirmations.question(), [...switches.pending()]];
    await turnOffAsync();

    const save = "save clock,alarm,snooze for clock";
    expect(late).toEqual([[save, `report clock: Clock couldn't save, so nothing was turned off: ${Resources.formatTurnOffSaving("clock", [])}`], [], null, []]);
    expect(calls).toEqual([save, "set clock.enabled false"]);
  });

  it("waits with each change to a switch whose module still leaves until this window has let it go", async () => {
    const switches = TestBed.inject(ModuleSwitchService);
    const statuses = TestBed.inject(ModuleStatusService);
    isOn.set(false);

    const changes = [switches.setAsync("clock.enabled", true), switches.setAsync("notes.size", 3)];
    await changes[1];
    TestBed.tick();
    const waiting = [[...calls], switches.pending().get("clock.enabled")];
    statuses.set(statuses.modules().map(t => t.id === "clock" ? t.withState(ModuleState.Off, null) : t));
    TestBed.tick();
    await Promise.all(changes);

    expect(waiting).toEqual([["set notes.size 3"], true]);
    expect(calls).toEqual(["set notes.size 3", "set clock.enabled true"]);
  });

  it("never sends a switch to off that isn't decided yet when the window closes or an update saves, and decides it afterwards when the window stays", async () => {
    const switches = TestBed.inject(ModuleSwitchService);
    const confirmations = TestBed.inject(ConfirmationService);
    let release: () => void = () => undefined;
    saving = new Promise<void>(resolve => {
      release = resolve;
    });
    problems = [problem("Clock couldn't save its text in the window \"Plan\".")];

    for (const changes of [[false], [false, true, false]]) {
      calls.length = 0;
      const changing = changes.map(t => switches.setAsync("clock.enabled", t));
      await vi.waitFor(() => expect(calls.length).toBe(1));
      switches.sendQueued();
      const sent = calls.filter(t => t.startsWith("set "));
      release();
      for (let asked = 0; asked < changes.filter(t => !t).length; asked++) {
        await vi.waitFor(() => expect(confirmations.question()).not.toBeNull());
        confirmations.answer(false);
        await vi.waitFor(() => expect(confirmations.question()).toBeNull());
      }
      await Promise.all(changing);

      expect([sent, calls.filter(t => t.startsWith("set ")), holds]).toEqual([[], [], []]);
      saving = new Promise<void>(resolve => {
        release = resolve;
      });
    }
  });

  it("says that the text can be lost if the module is turned off now while nothing has failed yet", async () => {
    const switches = TestBed.inject(ModuleSwitchService);
    const confirmations = TestBed.inject(ConfirmationService);
    problems = [new TurnOffProblem("Clock is still saving its text.", false)];

    const off = switches.setAsync("clock.enabled", false);
    await vi.waitFor(() => expect(confirmations.question()).not.toBeNull());
    const question = confirmations.question();
    confirmations.answer(false);
    await off;

    expect(question).toEqual(new Confirmation("Turn off clock?", "Clock is still saving its text. If you turn it off now, that text can be lost.", "Turn off anyway", true));
  });

  it("leaves the module on and reports why while another question is open", async () => {
    const switches = TestBed.inject(ModuleSwitchService);
    const confirmations = TestBed.inject(ConfirmationService);
    const other = confirmations.confirmAsync(new Confirmation("Move Plan?", "Its form is lost.", "Move"), new AbortController().signal);
    problems = [problem("Clock couldn't save its text. The disk is full.")];

    await switches.setAsync("clock.enabled", false);
    confirmations.answer(true);

    expect(await other).toBe(true);
    expect(calls).toEqual(["save clock,alarm,snooze for clock", "report clock: Clock couldn't save, so nothing was turned off: Clock couldn't save its text. The disk is full."]);
  });

  it("takes a question without an answer back when the window closes, sending only a change made after it", async () => {
    const switches = TestBed.inject(ModuleSwitchService);
    const confirmations = TestBed.inject(ConfirmationService);
    problems = [problem("Clock couldn't save its text. The disk is full.")];

    const alone = switches.setAsync("clock.enabled", false);
    await vi.waitFor(() => expect(confirmations.question()).not.toBeNull());
    switches.sendQueued();
    const isOpen = !Object.isNull(confirmations.question());
    await alone;
    const sent = calls.filter(t => t.startsWith("set "));
    const off = switches.setAsync("clock.enabled", false);
    const on = switches.setAsync("clock.enabled", true);
    await vi.waitFor(() => expect(confirmations.question()).not.toBeNull());
    switches.sendQueued();
    await Promise.all([off, on]);

    expect([isOpen, sent]).toEqual([false, []]);
    expect(calls.filter(t => t.startsWith("set "))).toEqual(["set clock.enabled true"]);
  });

  it("ends with a module on when it is switched off and on again before its saves finish, writing each change in turn", async () => {
    const switches = TestBed.inject(ModuleSwitchService);
    let release: () => void = () => undefined;
    saving = new Promise<void>(resolve => {
      release = resolve;
    });

    const off = switches.setAsync("clock.enabled", false);
    const on = switches.setAsync("clock.enabled", true);
    await Promise.resolve();
    const beforeSaved = [...calls];
    release();
    await Promise.all([off, on]);

    expect(beforeSaved).toEqual(["save clock,alarm,snooze for clock"]);
    expect(calls).toEqual(["save clock,alarm,snooze for clock", "set clock.enabled false", "set clock.enabled true"]);
  });

  it("sends the edits of a list in order on close because each starts with the previous items", async () => {
    const switches = TestBed.inject(ModuleSwitchService);
    const first = switches.setAsync("notes.ignored", ["a"], []);
    const second = switches.setAsync("notes.ignored", ["a", "b"], ["a"]);

    switches.sendQueued();
    switches.sendQueued();
    await Promise.all([first, second]);

    expect(calls).toEqual(['set notes.ignored ["a"]', 'set notes.ignored ["a","b"]']);
  });

  it("reports each failed list edit to its caller when closing and clears the pending value", async () => {
    const switches = TestBed.inject(ModuleSwitchService);
    confirming = Promise.reject(new Error("The disk is full."));
    const first = switches.setAsync("notes.ignored", ["a"], []);
    const second = switches.setAsync("notes.ignored", ["a", "b"], ["a"]);

    switches.sendQueued();

    await Promise.all([first, second].map(t => expect(t).rejects.toThrow("The disk is full.")));
    expect(calls).toEqual(['set notes.ignored ["a"]', 'set notes.ignored ["a","b"]']);
    expect(switches.pending().has("notes.ignored")).toBe(false);
  });

  it("sends each setting's last queued change at once when asked, without its save or its confirmation, leaves out those between and a module's switch to off, and sends nothing again later", async () => {
    const switches = TestBed.inject(ModuleSwitchService);
    let release: () => void = () => undefined;
    confirming = new Promise<void>(resolve => {
      release = resolve;
    });
    saving = confirming;
    const changes = ["clock.step", "clock.step", "clock.step", "notes.size"].map((t, u) => switches.setAsync(t, u));
    changes.push(switches.setAsync("clock.enabled", false));
    await vi.waitFor(() => expect(calls.length).toBe(3));

    switches.sendQueued();
    const sent = calls.filter(t => t.startsWith("set "));
    switches.sendQueued();
    const again = calls.filter(t => t.startsWith("set "));
    release();
    await Promise.all(changes);
    switches.sendQueued();

    expect([sent.toSorted(), again]).toEqual([["set clock.step 0", "set clock.step 2", "set notes.size 3"], sent]);
    expect(calls.filter(t => t.startsWith("set "))).toEqual([...sent, "set clock.enabled false"]);
  });

  it("tells whoever made it that a change sent at once was not saved", async () => {
    const switches = TestBed.inject(ModuleSwitchService);
    confirming = Promise.reject(new Error("The disk is full."));

    const changing = switches.setAsync("clock.step", 1);
    switches.sendQueued();

    await expect(changing).rejects.toThrow("The disk is full.");
    expect(calls).toEqual(["set clock.step 1"]);
  });

  it("writes a setting's next change after one that failed, and rejects only the failed one", async () => {
    const switches = TestBed.inject(ModuleSwitchService);
    saving = Promise.reject(new Error("The save broke."));

    const off = switches.setAsync("clock.enabled", false);
    const on = switches.setAsync("clock.enabled", true);

    await expect(off).rejects.toThrow("The save broke.");
    await on;
    expect(calls).toEqual(["save clock,alarm,snooze for clock", "set clock.enabled true"]);
  });

  it("tells each setting's last value given while its changes are on their way, a reset's default included, and none once they have ended or failed", async () => {
    const switches = TestBed.inject(ModuleSwitchService);
    let release: () => void = () => undefined;
    confirming = new Promise<void>(resolve => {
      release = resolve;
    });

    const first = switches.setAsync("notes.ignored", ["a"]);
    const second = switches.setAsync("notes.ignored", ["a", "b"]);
    const reset = switches.resetAsync(define("notes.enabled", true));
    const given = [...switches.pending()];
    release();
    await first;
    const between = switches.pending().get("notes.ignored");
    await Promise.all([second, reset]);
    const ended = switches.pending().size;
    confirming = Promise.reject(new Error("The disk is full."));
    await expect(switches.setAsync("notes.ignored", [])).rejects.toThrow("The disk is full.");

    expect(given).toEqual([["notes.ignored", ["a", "b"]], ["notes.enabled", true]]);
    expect([between, ended, switches.pending().size]).toEqual([["a", "b"], 0, 0]);
  });

  it("writes true, and any setting that is no module's switch, without saving", async () => {
    problems = [problem("Clock couldn't save.")];
    const switches = TestBed.inject(ModuleSwitchService);

    await switches.setAsync("clock.enabled", true);
    await switches.setAsync("notes.enabled", false);

    expect(calls).toEqual(["set clock.enabled true", "set notes.enabled false"]);
  });

  it("saves before a reset turns a module off, and resets a switch whose default is on without saving", async () => {
    const switches = TestBed.inject(ModuleSwitchService);

    await switches.resetAsync(define("snooze.enabled", false));
    await switches.resetAsync(define("clock.enabled", true));
    problems = [problem("Clock couldn't save.")];
    const refused = switches.resetAsync(define("snooze.enabled", false));
    await vi.waitFor(() => expect(TestBed.inject(ConfirmationService).question()).not.toBeNull());
    TestBed.inject(ConfirmationService).answer(false);
    await refused;

    expect(calls).toEqual([
      "save snooze for snooze",
      "reset snooze.enabled",
      "reset clock.enabled",
      "save snooze for snooze"
    ]);
  });
});
