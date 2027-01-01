/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler, type WritableSignal, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import "@noldova/context.core";
import { ModuleState, ModuleStatus, QualifiedName, SettingChange, SettingKey } from "@noldova/desktop.protocol";

import { ClosingService } from "../../../src/app/services/closing.service";
import { LiveViewService } from "../../../src/app/services/live-view.service";
import { ModuleHoldService } from "../../../src/app/services/module-hold.service";
import { ModuleStatusService } from "../../../src/app/services/module-status.service";
import { UnsavedTextsService } from "../../../src/app/services/unsaved-texts.service";
import { WindowPartHostService } from "../../../src/app/services/window-part-host.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("ModuleHoldService", () => {
  let bridge: PreloadBridgeFixture;
  let errors: unknown[];
  let views: string;
  let dialogs: string;
  let leaving: WritableSignal<readonly string[]>;
  let generation: WritableSignal<number>;
  let saves: Map<string, readonly (() => Promise<void>)[]>;

  const status = (id: string, dependencies: readonly string[], state: ModuleState = ModuleState.Active): ModuleStatus =>
    new ModuleStatus(id, "0.0.1", id, `${id} for the specs.`, dependencies, new Map(), state, state === ModuleState.Blocked ? "The clock is off." : null, state === ModuleState.Blocked ? "clock" : null, [], id === "clock" ? "clock.enabled" : null);
  const turn = (isOn: boolean): void =>
    bridge.publishEvent("desktop.settingsChanged", new SettingChange(new SettingKey(QualifiedName.parse("clock.enabled")), isOn, true).toJson());
  const report = (): void => bridge.publishEvent("desktop.modulesChanged", { modules: [] });
  const held = (): string => {
    expect(dialogs).toBe(views);
    return views;
  };

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    errors = [];
    views = "none";
    dialogs = "none";
    leaving = signal([]);
    generation = signal(1);
    saves = new Map([["clock", [() => Promise.resolve()]]]);
    TestBed.configureTestingModule({
      providers: [
        { provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } },
        { provide: LiveViewService, useValue: { holdModules: (moduleIds: ReadonlySet<string>) => {
          views = [...moduleIds].join(",");
        } } },
        { provide: WindowPartHostService, useValue: { leaving, generation, listSaves: () => saves, holdModules: (moduleIds: ReadonlySet<string>) => {
          dialogs = [...moduleIds].join(",");
        } } }
      ]
    });
    TestBed.inject(ModuleStatusService).set([status("clock", []), status("alarm", ["clock"]), status("notes", [])]);
  });

  afterEach(() => PreloadBridgeFixture.remove());

  it("holds modules at once in this window, and lets go of them here and in the others once", () => {
    const holds = TestBed.inject(ModuleHoldService);

    holds.hold("clock", new Set(["clock", "alarm"]));
    holds.hold("notes", new Set(["notes"]));
    const both = held();
    holds.release("clock");
    holds.release("clock");

    expect([both, held(), bridge.modulesReleased]).toEqual(["clock,alarm,notes", "notes", ["clock"]]);
  });

  it("keeps a module that is switched off held until it is off, also once the save lets go", () => {
    const holds = TestBed.inject(ModuleHoldService);
    holds.hold("clock", new Set(["clock", "alarm"]));

    turn(false);
    holds.release("clock");
    const turningOff = held();
    TestBed.inject(ModuleStatusService).set([status("clock", [], ModuleState.Off), status("alarm", ["clock"], ModuleState.Blocked), status("notes", [])]);
    TestBed.tick();

    expect([turningOff, held()]).toEqual(["clock,alarm", ""]);
  });

  it("keeps a module held that is switched off and on again until the runtime reports it after that, or the window has read the modules anew", () => {
    const stop = TestBed.inject(ModuleHoldService).listen();
    const seen: string[] = [];
    const note = (): void => {
      TestBed.tick();
      seen.push(held());
    };

    turn(false);
    report();
    note();
    turn(true);
    note();
    report();
    note();
    turn(false);
    turn(true);
    note();
    generation.set(2);
    note();
    stop();

    expect(seen).toEqual(["clock,alarm", "clock,alarm", "", "clock,alarm", ""]);
  });

  for (const order of ["before", "after"])
    it(`keeps what a window that closed held until it has heard what that window still wrote, with the switch on again ${order} the answer`, async () => {
      let answer: (value: unknown) => void = () => undefined;
      bridge.responses.set("desktop.modules", new Promise(resolve => {
        answer = resolve;
      }));
      const stop = TestBed.inject(ModuleHoldService).listen();
      TestBed.tick();
      bridge.holdModules(["clock", "alarm"]);

      bridge.holdModules([]);
      const gap = held();
      turn(false);
      if (order === "before")
        turn(true);
      TestBed.tick();
      const applied = vi.spyOn(TestBed.inject(LiveViewService), "holdModules");
      answer({ payload: { modules: [] } });
      await vi.waitFor(() => expect(applied).toHaveBeenCalled());
      TestBed.tick();
      if (order === "after")
        turn(true);
      const committed = held();
      leaving.set(["clock", "alarm"]);
      report();
      TestBed.tick();
      const leaves = held();
      leaving.set([]);
      await vi.waitFor(() => {
        TestBed.tick();
        expect(held()).toBe("");
      });
      stop();

      expect([gap, committed, leaves]).toEqual(["clock,alarm", "clock,alarm", "clock,alarm"]);
    });

  for (const [code, reported] of [["Disconnected", 0], ["Internal", 1]] as const)
    it(`lets go of what another window held when the runtime answers ${code}, reporting ${reported === 0 ? "nothing" : "it"}`, async () => {
      bridge.responses.set("desktop.modules", { failure: { code, message: "No answer." } });
      const stop = TestBed.inject(ModuleHoldService).listen();

      bridge.holdModules(["clock"]);
      bridge.holdModules([]);
      await vi.waitFor(() => expect(held()).toBe(""));
      stop();

      expect(errors.length).toBe(reported);
    });

  it("holds the modules whose parts still leave, also once their switch is on again", () => {
    TestBed.inject(ModuleHoldService);
    turn(false);
    TestBed.tick();
    leaving.set(["clock", "alarm"]);
    turn(true);
    TestBed.tick();
    const leaves = held();
    leaving.set([]);
    generation.set(2);
    TestBed.tick();

    expect([leaves, held()]).toEqual(["clock,alarm", ""]);
  });

  for (const moduleId of ["clock", "alarm"])
    it(`tells of a text that a command begun before the hold puts back in ${moduleId} after this window saved, and of none that came before that`, async () => {
      const texts = TestBed.inject(UnsavedTextsService);
      const stop = TestBed.inject(ModuleHoldService).listen();
      await vi.waitFor(() => expect(held()).toBe(""));
      let refuse: () => void = () => undefined;
      const command = new Promise<void>(resolve => {
        refuse = resolve;
      }).then(() => texts.register(moduleId, null));

      texts.register("notes", null);
      bridge.holdModules(["clock", "alarm"]);
      const saved = await TestBed.inject(ClosingService).saveHereToTurnOffAsync(new Set(["clock", "alarm"]));
      const before = [...bridge.heldTexts];
      refuse();
      await command;
      const late = [...bridge.heldTexts];
      bridge.heldTexts.splice(0);
      const named = await TestBed.inject(ClosingService).saveHereToTurnOffAsync(new Set(["clock", "alarm"]));
      bridge.holdModules([]);
      await vi.waitFor(() => expect(held()).toBe(""));
      texts.register("clock", null);
      stop();

      expect([saved, before, late, named.map(t => t.title), bridge.heldTexts]).toEqual([[], [], [moduleId], [moduleId], []]);
    });

  it("tells of a second text in a module that this window already named for its first, whose save failed", async () => {
    const texts = TestBed.inject(UnsavedTextsService);
    const stop = TestBed.inject(ModuleHoldService).listen();
    saves.set("clock", [() => {
      texts.register("clock", null);
      return Promise.reject(new Error("The disk is full."));
    }]);
    bridge.holdModules(["clock"]);

    const named = await TestBed.inject(ClosingService).saveHereToTurnOffAsync(new Set(["clock"]));
    const before = [...bridge.heldTexts];
    texts.register("clock", null);
    stop();

    expect([named.map(t => t.title), before, bridge.heldTexts]).toEqual([["clock"], [], ["clock"]]);
  });

  it("tells of a text that comes back in a saved module while another module in this window still saves", async () => {
    const texts = TestBed.inject(UnsavedTextsService);
    const stop = TestBed.inject(ModuleHoldService).listen();
    let finish: () => void = () => undefined;
    const slow = new Promise<void>(resolve => {
      finish = resolve;
    });
    saves.set("alarm", [() => slow]);
    bridge.holdModules(["clock", "alarm"]);
    const unnamed = vi.spyOn(TestBed.inject(ModuleHoldService), "unname");

    const saving = TestBed.inject(ClosingService).saveHereToTurnOffAsync(new Set(["clock", "alarm"]));
    await vi.waitFor(() => expect(unnamed).toHaveBeenCalledWith("clock"));
    texts.register("clock", null);
    finish();
    const named = await saving;
    stop();

    expect([named, bridge.heldTexts]).toEqual([[], ["clock"]]);
  });

  it("holds what another window holds, from its start on, until that window lets go or this one stops listening", async () => {
    bridge.heldModules = Promise.resolve(["notes"]);
    const holds = TestBed.inject(ModuleHoldService);

    const stop = holds.listen();
    await vi.waitFor(() => expect(held()).toBe("notes"));
    bridge.holdModules(["clock"]);
    await vi.waitFor(() => expect(held()).toBe("clock"));
    bridge.holdModules([]);
    await vi.waitFor(() => expect(held()).toBe(""));
    stop();
    bridge.holdModules(["clock"]);

    expect([held(), errors]).toEqual(["", []]);
  });

  it("goes by what it heard last when the answer to its question at the start comes after that", async () => {
    let answer: (value: unknown) => void = () => undefined;
    bridge.heldModules = new Promise(resolve => {
      answer = resolve;
    });
    const stop = TestBed.inject(ModuleHoldService).listen();

    bridge.holdModules([]);
    answer(["notes"]);
    const applied = vi.spyOn(TestBed.inject(LiveViewService), "holdModules");
    await vi.waitFor(() => expect(applied).toHaveBeenCalled());
    stop();

    expect(held()).toBe("");
  });

  it("reports a question or a release that fails, and goes on", async () => {
    const failures = [new Error("no answer"), new Error("no release")];
    bridge.heldModules = Promise.reject(failures[0]);
    bridge.releasingModules = Promise.reject(failures[1]);
    const holds = TestBed.inject(ModuleHoldService);

    const stop = holds.listen();
    holds.hold("notes", new Set(["notes"]));
    holds.release("notes");
    await vi.waitFor(() => expect(errors.length).toBe(2));
    stop();

    expect(errors).toEqual(expect.arrayContaining(failures));
    expect(held()).toBe("");
  });
});
