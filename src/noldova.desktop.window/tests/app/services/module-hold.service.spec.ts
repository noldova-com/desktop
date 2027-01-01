/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import "@noldova/context.core";
import { ModuleState, ModuleStatus, QualifiedName, SettingChange, SettingKey } from "@noldova/desktop.protocol";

import { LiveViewService } from "../../../src/app/services/live-view.service";
import { ModuleHoldService } from "../../../src/app/services/module-hold.service";
import { ModuleStatusService } from "../../../src/app/services/module-status.service";
import { WindowPartHostService } from "../../../src/app/services/window-part-host.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("ModuleHoldService", () => {
  let bridge: PreloadBridgeFixture;
  let errors: unknown[];
  let views: string;
  let dialogs: string;

  const status = (id: string, dependencies: readonly string[], state: ModuleState = ModuleState.Active): ModuleStatus =>
    new ModuleStatus(id, "0.0.1", id, `${id} for the specs.`, dependencies, new Map(), state, state === ModuleState.Blocked ? "The clock is off." : null, state === ModuleState.Blocked ? "clock" : null, [], id === "clock" ? "clock.enabled" : null);
  const turn = (isOn: boolean): void =>
    bridge.publishEvent("desktop.settingsChanged", new SettingChange(new SettingKey(QualifiedName.parse("clock.enabled")), isOn, true).toJson());
  const held = (): string => {
    expect(dialogs).toBe(views);
    return views;
  };

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    errors = [];
    views = "none";
    dialogs = "none";
    TestBed.configureTestingModule({
      providers: [
        { provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } },
        { provide: LiveViewService, useValue: { holdModules: (moduleIds: ReadonlySet<string>) => {
          views = [...moduleIds].join(",");
        } } },
        { provide: WindowPartHostService, useValue: { holdModules: (moduleIds: ReadonlySet<string>) => {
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

  it("keeps a module that is switched off held until it is off, or is switched on again, also once the save lets go", () => {
    const holds = TestBed.inject(ModuleHoldService);
    holds.hold("clock", new Set(["clock", "alarm"]));

    turn(false);
    holds.release("clock");
    const turningOff = held();
    turn(true);
    TestBed.tick();
    const on = held();
    turn(false);
    TestBed.tick();
    const again = held();
    TestBed.inject(ModuleStatusService).set([status("clock", [], ModuleState.Off), status("alarm", ["clock"], ModuleState.Blocked), status("notes", [])]);
    TestBed.tick();

    expect([turningOff, on, again, held()]).toEqual(["clock,alarm", "", "clock,alarm", ""]);
  });

  it("holds what another window holds, from its start on, until that window lets go or this one stops listening", async () => {
    bridge.heldModules = Promise.resolve(["notes"]);
    const holds = TestBed.inject(ModuleHoldService);

    const stop = holds.listen();
    await vi.waitFor(() => expect(held()).toBe("notes"));
    bridge.holdModules(["clock"]);
    const changed = held();
    bridge.holdModules([]);
    const none = held();
    stop();
    bridge.holdModules(["clock"]);

    expect([changed, none, held()]).toEqual(["clock", "", ""]);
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
