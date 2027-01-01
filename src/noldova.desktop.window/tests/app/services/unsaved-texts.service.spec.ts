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
    release(true);
    stop();
    await service.settleAsync();

    expect([early, once, isKept, service.keepsAll("notes")]).toEqual([0, [handed("Ship it.", true)], true, false]);
    expect(bridge.textCalls).toEqual([handed("Ship it.", true), handed("Ship it now.", true), "forget notes plan"]);
    expect([bridge.unsavedText, errors]).toEqual([[true, false], []]);
  });

  it("names each of a module's open texts by its registration and edit number, read anew each time, and no other module's", () => {
    service.register("notes", readPlan);
    service.register("tasks", readPlan);
    const release = service.register("notes", null);
    const first = service.listDrafts("notes");
    const same = service.listDrafts("notes");
    plan = "Ship it now.";
    const edited = service.listDrafts("notes");
    release(true);

    expect([first.length, same, service.listDrafts("clock")]).toEqual([2, first, []]);
    expect([edited[0] === first[0], edited[1] === first[1]]).toEqual([false, true]);
    expect(service.listDrafts("notes")).toEqual(edited.slice(0, 1));
  });

  it("goes on after the save for as long as a text is left, and stops with the last one", async () => {
    const release = service.register("notes", readPlan);
    const stop = service.startKeeping();
    await service.settleAsync();
    stop();
    plan = "Ship it now.";
    await vi.advanceTimersByTimeAsync(1_000);
    const timers = [vi.getTimerCount()];
    release(true);
    timers.push(vi.getTimerCount());
    await vi.advanceTimersByTimeAsync(0);

    expect(bridge.textCalls).toEqual([handed("Ship it.", true), handed("Ship it now.", true), "forget notes plan"]);
    expect(timers).toEqual([1, 0]);
  });

  it("goes on by itself with a text begun after a save that left none, and not before the first save", async () => {
    const releaseEarly = service.register("notes", readPlan);
    const timers = [vi.getTimerCount()];
    releaseEarly(false);
    service.startKeeping()();
    timers.push(vi.getTimerCount());
    const release = service.register("notes", readPlan);
    await vi.advanceTimersByTimeAsync(1_000);
    timers.push(vi.getTimerCount());
    const calls = [...bridge.textCalls];
    release(false);
    timers.push(vi.getTimerCount());

    expect([timers, calls]).toEqual([[0, 0, 1, 0], [handed("Ship it.", true)]]);
  });

  it("waits for the last copy however long it takes, reads the texts again after it, and says whether all are kept", async () => {
    let text = "Ship";
    service.register("notes", () => new KeptText("plan", "Your plan", text));
    const answers: ((isKept: boolean) => void)[] = [];
    for (let count = 0; count < 3; count++)
      bridge.keepAnswers.push(new Promise(resolve => answers.push(resolve)));
    void service.settleAsync();
    let isKept: boolean | null = null;
    const last = service.keepLastAsync().then(t => {
      isKept = t;
    });
    answers[0]?.(true);
    await vi.advanceTimersByTimeAsync(10_000);
    const early = isKept;
    text = "Ship it.";
    answers[1]?.(true);
    await vi.waitFor(() => expect(bridge.textCalls.length).toBe(3));
    const between = isKept;
    answers[2]?.(true);
    await last;

    expect([early, between, isKept, bridge.textCalls.at(-1)]).toEqual([null, null, true, handed("Ship it.", true)]);
  });

  it("writes the last copy again though nothing changed, and says no when it fails, a text can't be read, or yes without any", async () => {
    const empty = await service.keepLastAsync();
    const release = service.register("notes", readPlan);
    await service.settleAsync();
    bridge.keepAnswers.push(Promise.resolve(false));
    const failed = await service.keepLastAsync();
    const kept = await service.keepLastAsync();
    service.register("tasks", null);
    const unreadable = await service.keepLastAsync();
    release(false);

    expect([empty, failed, kept, unreadable]).toEqual([true, false, true, false]);
  });

  it("names every text by its registration and how often it changed, those it hands over first", async () => {
    const releaseClock = service.register("clock", null);
    const release = service.register("notes", readPlan);
    await service.settleAsync();
    await service.keepLastAsync();
    plan = "Ship it now.";
    await service.settleAsync();
    releaseClock(false);
    release(false);

    expect(bridge.drafts).toEqual(["1 0", "1 0,2 0", "keep 2 1,1 0", "keep 2 1,1 0", "keep 2 2,1 0", "2 2", ""]);
  });

  it("stops with the window, and keeps one timer for two saves at once", () => {
    service.register("notes", readPlan);
    const stops = [service.startKeeping(), service.startKeeping()];
    const timers = [vi.getTimerCount()];
    for (const stop of stops)
      stop();
    timers.push(vi.getTimerCount());
    TestBed.resetTestingModule();
    timers.push(vi.getTimerCount());

    expect(timers).toEqual([1, 1, 0]);
  });

  it("waits for a hand-over that is still running before it says whether the text is kept", async () => {
    let answer: (isKept: boolean) => void = () => undefined;
    bridge.keepAnswers.push(new Promise(resolve => {
      answer = resolve;
    }));
    service.register("notes", readPlan);
    const stop = service.startKeeping();
    await vi.advanceTimersByTimeAsync(1_000);

    const settling = service.settleAsync().then(() => service.keepsAll("notes"));
    await vi.advanceTimersByTimeAsync(100);
    answer(true);
    stop();

    expect([await settling, bridge.textCalls.length]).toEqual([true, 1]);
  });

  it("doesn't call a text kept any more once it can't be read, and says so also when nothing else is left to keep", async () => {
    const failure = new Error("Too long.");
    let isLong = false;
    service.register("notes", () => {
      if (isLong)
        throw failure;
      return readPlan();
    });
    await service.settleAsync();
    const isKept = [service.keepsAll("notes")];
    isLong = true;
    await service.settleAsync();
    isKept.push(service.keepsAll("notes"));

    expect([isKept, bridge.textCalls, errors]).toEqual([[true, false], [handed("Ship it.", true), "keep [] false"], [failure]]);
  });

  it("keeps only the first of two texts under the same key of a module", async () => {
    const release = service.register("notes", readPlan);
    service.register("notes", () => new KeptText("plan", "Your plan", "Another."));
    await service.settleAsync();
    const isKept = service.keepsAll("notes");
    release(true);
    await service.settleAsync();

    expect([isKept, service.keepsAll("notes")]).toEqual([false, true]);
    expect(bridge.textCalls).toEqual([handed("Ship it.", false), "forget notes plan", handed("Another.", true)]);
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

  it("tries a refused text each second only during a save, and after it once the text changed or the next close starts", async () => {
    bridge.keepAnswers.push(...Array.from({ length: 5 }, () => Promise.resolve(false)));
    service.register("notes", readPlan);
    const stop = service.startKeeping();
    await vi.advanceTimersByTimeAsync(2_000);
    const calls = [bridge.textCalls.length];
    stop();
    await vi.advanceTimersByTimeAsync(10_000);
    calls.push(bridge.textCalls.length);
    plan = "Ship it now.";
    await vi.advanceTimersByTimeAsync(10_000);
    calls.push(bridge.textCalls.length);
    const stopNext = service.startKeeping();
    await vi.advanceTimersByTimeAsync(1_000);
    calls.push(bridge.textCalls.length);
    stopNext();

    expect([calls, service.keepsAll("notes")]).toEqual([[2, 2, 3, 4], false]);
  });

  it("logs a read that fails once, and again only after it worked in between", async () => {
    const failure = new Error("Too long.");
    let isLong = true;
    service.register("notes", () => {
      if (isLong)
        throw failure;
      return readPlan();
    });
    service.startKeeping()();
    await vi.advanceTimersByTimeAsync(5_000);
    const logged = [errors.length];
    isLong = false;
    await vi.advanceTimersByTimeAsync(1_000);
    isLong = true;
    await vi.advanceTimersByTimeAsync(5_000);
    logged.push(errors.length);

    expect(logged).toEqual([1, 2]);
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
