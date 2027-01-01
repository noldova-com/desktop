/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { ModuleState, ModuleStatus } from "@noldova/desktop.protocol";

import { InputHoldService } from "../../../src/app/services/input-hold.service";
import { ModuleStatusService } from "../../../src/app/services/module-status.service";
import { UnsavedTextsService } from "../../../src/app/services/unsaved-texts.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("InputHoldService", () => {
  let bridge: PreloadBridgeFixture;
  let service: InputHoldService;
  let stop: () => void;
  let field: HTMLTextAreaElement;
  let keys: string[];
  const note = (event: KeyboardEvent): number => keys.push(event.key);
  const press = (key: string): boolean => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    service = TestBed.inject(InputHoldService);
    stop = service.listen();
    field = document.createElement("textarea");
    document.body.append(field);
    field.focus();
    keys = [];
    document.addEventListener("keydown", note);
  });

  afterEach(() => {
    stop();
    document.removeEventListener("keydown", note);
    field.remove();
    PreloadBridgeFixture.remove();
  });

  it("takes the focus and every key from the page while its input is held, and gives both back", () => {
    press("a");
    bridge.holdInput(true);
    bridge.holdInput(true);
    const isTaken = press("b");
    field.focus();
    const held = [document.body.inert, document.activeElement === field, isTaken];
    bridge.holdInput(false);
    press("c");

    expect(held).toEqual([true, false, false]);
    expect([document.body.inert, document.activeElement === field, keys]).toEqual([false, true, ["a", "c"]]);
  });

  it("lets the page's question be answered meanwhile, and gives the focus back to where it was before", () => {
    bridge.holdInput(true);
    service.setAsking(service, true);
    const asked = [document.body.inert, document.activeElement === field];
    service.setAsking(service, false);
    const heldAgain = document.body.inert;
    bridge.holdInput(false);

    expect([asked, heldAgain]).toEqual([[false, false], true]);
    expect(document.activeElement).toBe(field);
  });

  it("holds nothing for a question alone, and lets go once it stops listening", () => {
    service.setAsking(service, true);
    service.setAsking(service, false);
    const alone = [document.body.inert, document.activeElement === field];
    bridge.holdInput(true);
    stop();
    const stopped = document.body.inert;
    bridge.holdInput(true);

    expect([alone, stopped, document.body.inert]).toEqual([[false, true], false, false]);
  });

  it("says that no part of the modules that turned off is left here once that is so, and takes no input until the main process says so", () => {
    const statuses = TestBed.inject(ModuleStatusService);
    const status = (id: string, state: ModuleState): ModuleStatus => new ModuleStatus(id, "0.0.1", id, id, [], new Map(), state, null, null, [], `${id}.enabled`);
    const seen: unknown[] = [];
    const see = (): void => {
      TestBed.tick();
      seen.push([document.body.inert, service.isTurningOff("notes"), bridge.turnOffCalls.length]);
    };

    statuses.set([status("notes", ModuleState.Off), status("clock", ModuleState.Active)]);
    bridge.holdInput(true, ["notes"]);
    see();
    statuses.set([status("notes", ModuleState.Active), status("clock", ModuleState.Active)]);
    see();
    bridge.holdInput(true, ["notes"], true);
    see();
    statuses.set([status("notes", ModuleState.Off), status("clock", ModuleState.Active)]);
    see();
    bridge.holdInput(false);
    see();

    expect(seen).toEqual([[true, true, 0], [true, true, 0], [true, true, 0], [true, true, 1], [false, false, 1]]);
    expect(bridge.turnOffCalls).toEqual(["parts gone"]);
  });

  it("tells only of the texts of the modules that are turned off now, from their own save on", () => {
    const unsaved = TestBed.inject(UnsavedTextsService);
    const register = (): void => {
      for (const moduleId of ["notes", "clock"])
        unsaved.register(moduleId, null)(true);
    };
    const told: number[] = [];
    const act = (change: () => void): void => {
      change();
      register();
      told.push(bridge.turnOffCalls.length);
    };

    act(() => bridge.holdInput(true, ["notes"]));
    act(() => service.watchText());
    act(() => bridge.holdInput(true, ["notes"], true));
    act(() => bridge.holdInput(true, ["clock"]));
    act(() => service.watchText());

    expect([told, bridge.turnOffCalls]).toEqual([[0, 1, 1, 1, 2], ["late text", "late text"]]);
  });

  it("holds the input from the answer to its start on, and not when the start is refused", async () => {
    bridge.turnOffAnswers.push(false, true);

    const answers = [await service.startTurnOffAsync(new Set(["notes"])), document.body.inert, await service.startTurnOffAsync(new Set(["notes"])), document.body.inert];

    expect([answers, service.isTurningOff("notes")]).toEqual([[false, false, true, true], true]);
  });

  it("brings the window with the question forward for a press while it takes no input, and not for one while it does", () => {
    const point = (): boolean => document.documentElement.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));

    point();
    bridge.holdInput(true, ["notes"]);
    point();
    service.setAsking(service, true);
    point();

    expect(bridge.turnOffCalls).toEqual(["show"]);
  });

  it("hands each key it takes to the commands, and leaves the key to the browser only when one of them took it", () => {
    const handed: string[] = [];
    service.passKeysTo(t => handed.push(t.key) > 1);

    press("a");
    bridge.holdInput(true);
    const isLeft = [press("b"), press("c")];

    expect([handed, isLeft, keys]).toEqual([["b", "c"], [false, true], ["a"]]);
  });

  it("learns once what a window that opens meanwhile takes, watches its texts from then on, and lets a newer word win", async () => {
    const unsaved = TestBed.inject(UnsavedTextsService);
    bridge.inputHold = Promise.resolve({ isHeld: true, moduleIds: ["notes"] });
    await Promise.all([service.loadAsync(), service.loadAsync()]);
    unsaved.register("notes", null)(true);
    unsaved.register("clock", null)(true);
    const isHeld = [document.body.inert];
    stop();
    TestBed.resetTestingModule();
    service = TestBed.inject(InputHoldService);
    stop = service.listen();
    const loading = service.loadAsync();
    bridge.holdInput(false);
    await loading;
    isHeld.push(document.body.inert);

    expect([isHeld, bridge.turnOffCalls]).toEqual([[true, false], ["late text"]]);
  });
});
