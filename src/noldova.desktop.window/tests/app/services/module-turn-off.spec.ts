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
import { KeptText, ModuleState, ModuleStatus } from "@noldova/desktop.protocol";

import type { Confirmation } from "../../../src/app/models/confirmation";
import { ModuleSwitchTokens } from "../../../src/app/models/module-switch-tokens";
import { ClosingService } from "../../../src/app/services/closing.service";
import { ConfirmationService } from "../../../src/app/services/confirmation.service";
import { LayoutService } from "../../../src/app/services/layout.service";
import { ModuleHoldService } from "../../../src/app/services/module-hold.service";
import { ModuleStatusService } from "../../../src/app/services/module-status.service";
import { ModuleSwitchService } from "../../../src/app/services/module-switch.service";
import { SettingsService } from "../../../src/app/services/settings.service";
import { UnsavedTextsService } from "../../../src/app/services/unsaved-texts.service";
import { WindowPartHostService } from "../../../src/app/services/window-part-host.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("Turning a module off while two windows hold its text", () => {
  const outcomes = ["fails", "is silent", "saves"];
  const changes = ["nothing", "types here", "types there", "begins there"];
  const title = document.title;
  let bridge: PreloadBridgeFixture;
  let here: number;
  let there: number[];
  let edits: number;
  let saved: string;
  let agreed: ReadonlySet<string>;
  let questions: number;
  let lost: readonly string[];
  let writes: number;
  let rounds: readonly (readonly [string, string])[];

  const listThere = (): readonly string[] => there.map((t, u) => `there ${u} ${t}`);
  const drafts = (): readonly string[] => there.map((t, u) => `${u} ${t}`);

  function useOutcome(outcome: string): void {
    saved = outcome;
    const failure = outcome === "fails" ? { title: "notes", text: "The disk is full.", isKept: false, isSaving: false, drafts: drafts() }
      : { title: "", text: "", isKept: false, isSaving: false, drafts: [`silent after ${edits}`, ...there.map((_, u) => `${u} 0`)] };
    bridge.moduleSaveProblems = [{ key: "b", title: "Plan", failures: outcome === "saves" ? [] : [failure] }];
  }

  function change(what: string): void {
    edits += what.endsWith("there") ? 1 : 0;
    if (what === "types here")
      here++;
    else if (what === "types there")
      there[0] = (there[0] ?? 0) + 1;
    else if (what === "begins there")
      there.push(0);
  }

  function answer(question: Confirmation): boolean {
    const namesHere = question.text.includes("\"Note 1\"");
    const namesThere = question.text.includes("\"Plan\"") || question.text.includes("1 more window");
    agreed = new Set([...namesHere ? [`here ${here}`] : [], ...namesThere ? listThere() : []]);
    const [outcome, what] = rounds[questions] ?? [saved, "nothing"];
    questions++;
    change(what);
    useOutcome(outcome);
    return true;
  }

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    document.title = "Note 1";
    TestBed.configureTestingModule({
      providers: [
        { provide: ErrorHandler, useValue: { handleError: () => undefined } },
        { provide: WindowPartHostService, useValue: { listSaves: () => new Map([["notes", [() => Promise.reject(new Error("The disk is full."))]]]) } },
        { provide: ModuleHoldService, useValue: { hold: () => undefined, release: () => undefined } },
        { provide: LayoutService, useValue: {} },
        { provide: ConfirmationService, useValue: { question: () => null, confirmAsync: (t: Confirmation) => Promise.resolve(answer(t)) } },
        { provide: ModuleSwitchTokens.saver, useExisting: ClosingService },
        {
          provide: SettingsService, useValue: {
            setAsync: () => {
              writes++;
              lost = [`here ${here}`, ...saved === "saves" ? [] : listThere()];
              return Promise.resolve();
            }
          }
        }
      ]
    });
    TestBed.inject(ModuleStatusService).set([new ModuleStatus("notes", "0.0.1", "notes", "Notes for the specs.", [], new Map(), ModuleState.Active, null, null, [], "notes.enabled")]);
    TestBed.inject(UnsavedTextsService).register("notes", () => new KeptText("plan", "Your plan", `Edit ${here}`));
  });

  afterEach(() => {
    document.title = title;
    PreloadBridgeFixture.remove();
  });

  it("never loses a text the question the person agreed to didn't hold, whatever fails and whatever they type meanwhile, and asks once when nothing changes", async () => {
    const steps = outcomes.flatMap(t => changes.map((u): readonly [string, string] => [t, u]));
    const wrong: unknown[] = [];
    for (const first of outcomes)
      for (const second of steps)
        for (const third of steps) {
          here = 0;
          there = [0];
          edits = 0;
          questions = 0;
          lost = [];
          writes = 0;
          agreed = new Set();
          rounds = [second, third];
          useOutcome(first);

          await TestBed.inject(ModuleSwitchService).setAsync("notes.enabled", false);

          const isCalm = [second, third].every(([t, u]) => t === first && u === "nothing");
          if (writes !== 1 || lost.some(t => !agreed.has(t)) || isCalm && questions !== 1)
            wrong.push([first, second, third, lost, [...agreed], questions]);
        }

    expect(wrong).toEqual([]);
  });
});
