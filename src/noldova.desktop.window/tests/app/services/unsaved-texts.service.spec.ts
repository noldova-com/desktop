/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { KeptText } from "@noldova/desktop.protocol";

import { UnsavedTextsService } from "../../../src/app/services/unsaved-texts.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("UnsavedTextsService", () => {
  let bridge: PreloadBridgeFixture;
  let errors: unknown[];
  let service: UnsavedTextsService;
  let plan: string;

  const readPlan = (): KeptText => new KeptText("plan", "Your plan", plan);
  const handed = (text: string, isComplete: boolean): string =>
    `keep ${JSON.stringify([{ module: "notes", text: { key: "plan", name: "Your plan", text, hasFiles: false } }])} ${isComplete}`;

  beforeEach(() => {
    vi.useFakeTimers();
    bridge = PreloadBridgeFixture.install();
    errors = [];
    plan = "Ship it.";
    TestBed.configureTestingModule({ providers: [{ provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } }] });
    service = TestBed.inject(UnsavedTextsService);
  });

  afterEach(() => {
    vi.useRealTimers();
    PreloadBridgeFixture.remove();
  });

  it("hands the text over once a close has taken a second, again only when it changed, and removes it once it's saved", async () => {
    const release = service.register("notes", readPlan);
    const stop = service.startKeeping();
    await vi.advanceTimersByTimeAsync(999);
    const early = bridge.textCalls.length;
    await vi.advanceTimersByTimeAsync(2_001);
    const once = [...bridge.textCalls];
    plan = "Ship it now.";
    await vi.advanceTimersByTimeAsync(1_000);
    const isKept = service.keepsAll("notes");
    stop();
    plan = "Later.";
    await vi.advanceTimersByTimeAsync(5_000);
    release(true);
    await service.settleAsync();

    expect([early, once, isKept, service.keepsAll("notes")]).toEqual([0, [handed("Ship it.", true)], true, false]);
    expect(bridge.textCalls).toEqual([handed("Ship it.", true), handed("Ship it now.", true), "forget notes plan"]);
    expect([bridge.unsavedText, errors]).toEqual([[true, false], []]);
  });

  it("leaves the text on the device when its part only goes away", async () => {
    const release = service.register("notes", readPlan);
    await service.settleAsync();
    release(false);
    await service.settleAsync();

    expect(bridge.textCalls).toEqual([handed("Ship it.", true)]);
  });

  it("says that not all is kept while a text can't be read or its part gives none, and logs a read that fails", async () => {
    const failure = new Error("Too long.");
    service.register("notes", readPlan);
    service.register("clock", null);
    service.register("clock", () => {
      throw failure;
    });

    await service.settleAsync();

    expect(bridge.textCalls).toEqual([handed("Ship it.", false)]);
    expect([service.keepsAll("notes"), service.keepsAll("clock"), service.keepsAll("tasks"), errors]).toEqual([true, false, false, [failure]]);
  });

  it("tries again after the device refused the text or the main process didn't answer", async () => {
    const failure = new Error("Gone.");
    bridge.keepAnswers.push(Promise.resolve(false), Promise.reject(failure));
    service.register("notes", readPlan);

    await service.settleAsync();
    const isKept = [service.keepsAll("notes")];
    await service.settleAsync();
    isKept.push(service.keepsAll("notes"));
    await service.settleAsync();
    isKept.push(service.keepsAll("notes"));

    expect([isKept, bridge.textCalls.length, errors]).toEqual([[false, false, true], 3, [failure]]);
  });

  it("waits half a second at most for the device, and an answer about an older text says nothing about a newer one", async () => {
    let answer: (isKept: boolean) => void = () => undefined;
    bridge.keepAnswers.push(new Promise(resolve => {
      answer = resolve;
    }), new Promise(() => undefined));
    service.register("notes", readPlan);
    let isSettled = false;

    const settling = service.settleAsync().then(() => {
      isSettled = true;
    });
    await vi.advanceTimersByTimeAsync(499);
    const early = isSettled;
    await vi.advanceTimersByTimeAsync(1);
    await settling;
    plan = "Ship it now.";
    void service.settleAsync();
    answer(true);
    await vi.advanceTimersByTimeAsync(500);

    expect([early, isSettled, service.keepsAll("notes")]).toEqual([false, true, false]);
  });

  it("logs a report or a removal that fails", async () => {
    const lost = new Error("Lost.");
    const gone = new Error("Gone.");
    vi.spyOn(bridge, "setUnsavedText").mockRejectedValueOnce(lost);
    vi.spyOn(bridge, "forgetKeptText").mockRejectedValueOnce(gone);
    const release = service.register("notes", readPlan);
    await service.settleAsync();
    release(true);
    await service.settleAsync();

    expect(errors).toEqual([lost, gone]);
  });
});
