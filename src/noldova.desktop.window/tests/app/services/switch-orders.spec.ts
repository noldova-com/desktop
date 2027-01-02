/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { ModuleState } from "@noldova/desktop.protocol";

import type { IWindowPart } from "../../../src/app/interfaces/i-window-part";
import { BuildTokens } from "../../../src/app/models/build-tokens";
import { WindowPartSource } from "../../../src/app/models/window-part-source";
import { InputHoldService } from "../../../src/app/services/input-hold.service";
import { WindowPartHostService } from "../../../src/app/services/window-part-host.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { WindowPartFixture } from "../../fixtures/window-part.fixture";

class SwitchedWindow {
  private static readonly TURNS: number = 3;

  private readonly bridge: PreloadBridgeFixture = PreloadBridgeFixture.install();
  private readonly log: string[] = [];
  private readonly startsOn: boolean;
  private readonly stopListening: () => void;
  private readonly waiting: { readonly turn: number; readonly answer: () => void }[] = [];
  private readonly applied: number[] = [];
  private written: number = 0;
  private handled: number = 0;
  private endLoad: (() => void) | null = null;
  private endSave: (() => void) | null = null;

  public readonly problems: string[] = [];

  public constructor(startsOn: boolean, startsInTurn: boolean) {
    this.startsOn = startsOn;
    const request = this.bridge.request.bind(this.bridge);
    vi.spyOn(this.bridge, "request").mockImplementation((method, payload, id) => method === "desktop.switchesHandled" ? this.waitAsync() : request(method, payload, id));
    vi.spyOn(this.bridge, "noteSwitchApplied").mockImplementation(t => this.noteApplied(t));
    this.bridge.responses.set("desktop.modules", { payload: this.report });
    if (startsInTurn) {
      this.written = 1;
      this.bridge.inputHold = Promise.resolve({ isHeld: startsOn, moduleIds: startsOn ? ["notes", "tasks"] : [], turn: 1 });
    }
    const notes = new WindowPartFixture("notes", this.log, t => t.registerSave(() => new Promise<void>(resolve => {
      this.endSave = resolve;
    })));
    TestBed.configureTestingModule({
      providers: [
        { provide: ErrorHandler, useValue: { handleError: (error: unknown) => this.problems.push(String(error)) } },
        {
          provide: BuildTokens.sources, useValue: [
            new WindowPartSource("notes", [], [], [], [], [], [], [], () => new Promise<IWindowPart>(resolve => {
              this.endLoad = () => resolve(notes);
            })),
            new WindowPartSource("tasks", ["notes"], [], [], [], [], [], [], () => Promise.resolve(new WindowPartFixture("tasks", this.log)))
          ]
        }
      ]
    });
    this.stopListening = TestBed.inject(InputHoldService).listen();
    TestBed.inject(WindowPartHostService);
  }

  public get steps(): readonly string[] {
    return [
      ...this.written < SwitchedWindow.TURNS ? ["write"] : [],
      ...this.handled < this.written ? ["handle"] : [],
      ...Object.isNull(this.endLoad) ? [] : ["load"],
      ...Object.isNull(this.endSave) ? [] : ["save"]
    ];
  }

  public async runAsync(step: string): Promise<void> {
    if (step === "write")
      this.bridge.applySwitch(++this.written);
    else if (step === "handle")
      this.handle();
    else if (step === "load") {
      this.endLoad?.();
      this.endLoad = null;
    }
    else {
      this.endSave?.();
      this.endSave = null;
    }
    await this.settleAsync();
  }

  public async settleAsync(): Promise<void> {
    for (let round = 0; round < 3; round++)
      await new Promise<void>(resolve => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => {
          port1.close();
          resolve();
        };
        port2.postMessage(null);
      });
  }

  public end(): void {
    const ended = `${this.applied.join(",")} ${this.active}`;
    const expected = `${Array.from({ length: SwitchedWindow.TURNS }, (_, t) => t + 1).join(",")} ${this.activeAfter(SwitchedWindow.TURNS)}`;
    if (ended !== expected)
      this.problems.push(`ends with ${ended} in place of ${expected}`);
    this.stopListening();
    PreloadBridgeFixture.remove();
    TestBed.resetTestingModule();
  }

  private get active(): string {
    return ["notes", "tasks"].filter(t => this.log.lastIndexOf(`activate ${t}`) > this.log.lastIndexOf(`deactivate ${t}`)).join(",");
  }

  private get report(): object {
    const isOn = this.isOnAfter(this.handled);
    const describe = (id: string, state: ModuleState, dependencies: readonly string[]): object =>
      ({ id, version: "0.0.1", displayName: id, description: id, dependencies, contributes: {}, state, switchSetting: `${id}.enabled`, ...state === ModuleState.Blocked ? { cause: "It depends on notes, which is off.", blockedBy: "notes" } : {} });
    return { modules: [describe("notes", isOn ? ModuleState.Active : ModuleState.Off, []), describe("tasks", isOn ? ModuleState.Active : ModuleState.Blocked, ["notes"])] };
  }

  private isOnAfter(turn: number): boolean {
    return this.startsOn === (turn % 2 === 0);
  }

  private activeAfter(turn: number): string {
    return this.isOnAfter(turn) ? "notes,tasks" : String.empty;
  }

  private waitAsync(): Promise<unknown> {
    const turn = this.written;
    return this.handled >= turn ? Promise.resolve({ payload: null }) : new Promise(resolve => this.waiting.push({ turn, answer: () => resolve({ payload: null }) }));
  }

  private handle(): void {
    this.handled++;
    this.bridge.responses.set("desktop.modules", { payload: this.report });
    this.bridge.publishEvent("desktop.modulesChanged", this.report);
    for (const { answer } of this.waiting.filter(t => t.turn === this.handled))
      answer();
  }

  private noteApplied(turn: number): void {
    this.applied.push(turn);
    const isLoading = !Object.isNull(this.endLoad);
    const isSaving = !Object.isNull(this.endSave);
    const later = Array.from({ length: this.handled - turn + 1 }, (_, t) => this.activeAfter(turn + t));
    if (isLoading || isSaving || !later.includes(this.active))
      this.problems.push(`turn ${turn} applied with ${this.active}${isLoading ? ", loading" : ""}${isSaving ? ", saving" : ""} after ${this.handled} turns`);
  }
}

describe("Every order of a few switches in a window", () => {
  afterEach(() => PreloadBridgeFixture.remove());

  it.each([
    ["a module that is on and still loads", true, false],
    ["a module that is off", false, false],
    ["a module that is being turned off while the window starts", true, true],
    ["a module that is being turned on while the window starts", false, true]
  ])("says that a turn is applied only after all the work of it and of every turn before, for %s and its dependent", async (_, startsOn, startsInTurn) => {
    const problems: string[] = [];
    const left: (readonly string[])[] = [[]];
    let count = 0;
    for (let first = left.pop(); !Object.isUndefined(first) && problems.length === 0; first = left.pop()) {
      const window = new SwitchedWindow(startsOn, startsInTurn);
      const steps: string[] = [];
      await window.settleAsync();
      for (let [next, ...rest] = window.steps; !Object.isUndefined(next); [next, ...rest] = window.steps) {
        if (steps.length >= first.length)
          left.push(...rest.map(t => [...steps, t]));
        const step = first[steps.length] ?? next;
        steps.push(step);
        await window.runAsync(step);
      }
      window.end();
      problems.push(...window.problems.map(t => `${steps.join(", ")}: ${t}`));
      count++;
    }

    expect(problems).toEqual([]);
    expect(count).toBeGreaterThan(20);
  });
});
