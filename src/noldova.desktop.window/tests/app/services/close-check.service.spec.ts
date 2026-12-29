/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Dialog } from "@angular/cdk/dialog";
import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { Layout } from "../../../src/app/models/layout/layout";
import { CloseNotice } from "../../../src/app/models/close-notice";
import { CloseCheckService } from "../../../src/app/services/close-check.service";
import type { LayoutService } from "../../../src/app/services/layout.service";
import { PreloadBridgeService } from "../../../src/app/services/preload-bridge.service";
import { TabLabelService } from "../../../src/app/services/tab-label.service";
import { Resources } from "../../../src/resources";
import { FullScreenFixture } from "../../fixtures/full-screen.fixture";
import { LayoutFixture } from "../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../fixtures/layout-service.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

@Component({ selector: "nol-test-question", template: "Save changes?" })
class QuestionComponent {
}

describe("CloseCheckService", () => {
  const { files, plan, todo, settings } = LayoutFixture;
  const registry = LayoutFixture.createRegistry();
  const prepared = Layout.createDefault(registry).openView(files, registry).openDocument(plan).openDocument(todo).openDocument(settings, true);
  let layout: LayoutService;
  let service: CloseCheckService;
  let bridge: PreloadBridgeFixture;
  let closed: number;

  beforeEach(async () => {
    bridge = PreloadBridgeFixture.install();
    layout = await LayoutServiceFixture.prepareAsync(registry, prepared);
    service = TestBed.inject(CloseCheckService);
    TestBed.inject(TabLabelService).setTitle(plan, "Plan");
    TestBed.inject(TabLabelService).setTitle(todo, "To do");
    closed = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(Dialog).closeAll();
    PreloadBridgeFixture.remove();
  });

  const done = (): void => {
    closed += 1;
  };

  async function settleAsync(): Promise<void> {
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
  }

  function openTabs(): readonly string[] {
    return layout.layout().documents.tabs.map(t => t.key);
  }

  it("closes tabs that have no close check at once, without asking", () => {
    const asked: string[] = [];
    service.register("notes.draft", t => Promise.resolve(asked.push(t) > 0));

    service.close([plan, settings, files], done);
    service.chooseInNotice(true);

    expect([openTabs(), layout.layout().isOpen(files), closed, asked]).toEqual([[todo.key], false, 1, []]);
  });

  it("asks each tab's check in tab order and stops at the first false, so that tab and the ones after it stay open", async () => {
    const asked: string[] = [];
    service.register("notes.note", t => Promise.resolve(asked.push(t) > 0 && t !== "todo"));

    service.close([plan, todo, settings], done);
    await vi.waitFor(() => expect(closed).toBe(1));

    expect([openTabs(), asked]).toEqual([[todo.key, settings.key], ["plan", "todo"]]);
  });

  it("keeps a tab open while its check runs, doesn't ask again when it is closed again meanwhile, and closes it once the check answers true", async () => {
    const asked: string[] = [];
    let answer: (canClose: boolean) => void = () => undefined;
    service.register("notes.note", t => {
      asked.push(t);
      return new Promise<boolean>(resolve => {
        answer = resolve;
      });
    });

    service.close([plan], done);
    service.close([plan], done);
    await vi.waitFor(() => expect(closed).toBe(1));
    const whileAsking = openTabs();
    answer(true);
    await vi.waitFor(() => expect(closed).toBe(2));

    expect([whileAsking, openTabs(), asked]).toEqual([[plan.key, todo.key, settings.key], [todo.key, settings.key], ["plan"]]);
  });

  it("stops asking once the check is withdrawn, and a withdrawn earlier check leaves a later one in place", async () => {
    const asked: string[] = [];
    const withdrawFirst = service.register("notes.note", t => Promise.resolve(asked.push(`first ${t}`) < 0));
    const withdrawSecond = service.register("notes.note", t => Promise.resolve(asked.push(`second ${t}`) > 0));
    withdrawFirst();
    service.close([plan], done);
    await vi.waitFor(() => expect(closed).toBe(1));
    withdrawSecond();
    service.close([todo], done);

    expect([openTabs(), asked, closed]).toEqual([[settings.key], ["second plan"], 2]);
  });

  it("lets the window close without holding the main process when no open document has a check", async () => {
    service.register("notes.draft", () => Promise.resolve(false));

    expect(await service.confirmWindowCloseAsync("request", false)).toBe(true);
    expect(bridge.holds).toEqual([]);
  });

  it("holds the main process, then asks each open document with a check in turn and keeps the window open at the first false", async () => {
    const asked: string[] = [];
    service.register("notes.note", t => Promise.resolve(asked.push(t) > 0 && t !== "plan"));

    const canClose = await service.confirmWindowCloseAsync("request", true);

    expect([canClose, bridge.holds, asked, openTabs()]).toEqual([false, ["request"], ["plan"], [plan.key, todo.key, settings.key]]);
  });

  it("waits for a tab close's running question when the window closes meanwhile, instead of asking that document again", async () => {
    const asked: string[] = [];
    let answer: (canClose: boolean) => void = () => undefined;
    service.register("notes.note", t => {
      asked.push(t);
      return t === "plan" ? new Promise<boolean>(resolve => {
        answer = resolve;
      }) : Promise.resolve(true);
    });

    service.close([plan], done);
    const canClose = service.confirmWindowCloseAsync("request", false);
    await vi.waitFor(() => expect(bridge.holds).toEqual(["request"]));
    const whileAsking = [...asked];
    answer(false);

    expect(await canClose).toBe(false);
    await vi.waitFor(() => expect(closed).toBe(1));
    expect([whileAsking, asked, openTabs()]).toEqual([["plan"], ["plan"], [plan.key, todo.key, settings.key]]);
    service.close([plan], done);
    await vi.waitFor(() => expect(asked).toEqual(["plan", "plan"]));
  });

  it("answers two close requests at once with one round of questions, holding the main process for each", async () => {
    const asked: string[] = [];
    let answer: (canClose: boolean) => void = () => undefined;
    service.register("notes.note", t => {
      asked.push(t);
      return t === "plan" ? new Promise<boolean>(resolve => {
        answer = resolve;
      }) : Promise.resolve(true);
    });

    const first = service.confirmWindowCloseAsync("close", false);
    const second = service.confirmWindowCloseAsync("quit", true);
    await vi.waitFor(() => expect(bridge.holds).toEqual(["close", "quit"]));
    answer(true);

    expect([await first, await second, asked]).toEqual([true, true, ["plan", "todo"]]);
  });

  it("lets the window close once every open document with a check answers true", async () => {
    const asked: string[] = [];
    service.register("notes.note", t => Promise.resolve(asked.push(t) > 0));

    expect(await service.confirmWindowCloseAsync("request", false)).toBe(true);
    expect(asked).toEqual(["plan", "todo"]);
  });

  it("shows a notice naming the document once its check hasn't answered for 10 seconds, and Close anyway lets the window close", async () => {
    vi.useFakeTimers();
    service.register("notes.note", t => t === "plan" ? new Promise<boolean>(() => undefined) : Promise.resolve(true));

    const canClose = service.confirmWindowCloseAsync("request", false);
    await settleAsync();
    await vi.advanceTimersByTimeAsync(9999);
    const before = service.notice();
    await vi.advanceTimersByTimeAsync(1);
    const notice = service.notice();
    service.chooseInNotice(true);

    expect([before, notice]).toEqual([null, new CloseNotice("Plan is taking a while to close",
      "It may still be busy. If you close it anyway, its unsaved changes may be lost. Keep open stops the window from closing.")]);
    expect(await canClose).toBe(true);
    expect(service.notice()).toBeNull();
  });

  it("names the app in a quit's notice, and Keep open keeps the app running", async () => {
    vi.useFakeTimers();
    service.register("notes.note", () => new Promise<boolean>(() => undefined));

    const canClose = service.confirmWindowCloseAsync("request", true);
    await settleAsync();
    await vi.advanceTimersByTimeAsync(10000);
    const notice = service.notice();
    service.chooseInNotice(false);

    expect(notice?.text).toBe("It may still be busy. If you close it anyway, its unsaved changes may be lost. Keep open stops Noldova Desktop Sample from quitting.");
    expect(await canClose).toBe(false);
  });

  it("asks about a close that came in full screen once the document has left it, and Keep open has the focus", async () => {
    vi.useFakeTimers();
    service.register("notes.note", () => new Promise<boolean>(() => undefined));
    TestBed.inject(PreloadBridgeService).onCloseRequest(t => void service.confirmWindowCloseAsync(t, false));
    const fullScreen = new FullScreenFixture();
    try {
      bridge.requestClose("request");
      await settleAsync();
      await vi.advanceTimersByTimeAsync(10000);
      const during = [bridge.holds.length, service.notice()];

      await fullScreen.endAsync();
      await settleAsync();
      await vi.advanceTimersByTimeAsync(10000);
      await settleAsync();

      expect(during).toEqual([0, null]);
      expect(FullScreenFixture.focused?.matches(Resources.keepOpenFocusSelector)).toBe(true);
    }
    finally {
      fullScreen.clear();
      vi.restoreAllMocks();
    }
  });

  it("counts the 10 seconds only while no dialog is open in the window, so a check's own question gets no notice on top of it", async () => {
    vi.useFakeTimers();
    let answer: (canClose: boolean) => void = () => undefined;
    service.register("notes.note", t => t === "plan" ? new Promise<boolean>(resolve => {
      answer = resolve;
    }) : Promise.resolve(true));

    const canClose = service.confirmWindowCloseAsync("request", false);
    await settleAsync();
    await vi.advanceTimersByTimeAsync(4000);
    const question = TestBed.inject(Dialog).open(QuestionComponent);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(30000);
    const detail = TestBed.inject(Dialog).open(QuestionComponent);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(30000);
    const whileAsking = service.notice();
    detail.close();
    question.close();
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(5999);
    const beforeTen = service.notice();
    await vi.advanceTimersByTimeAsync(1);
    const atTen = service.notice();
    answer(true);

    expect([whileAsking, beforeTen, atTen?.title]).toEqual([null, null, "Plan is taking a while to close"]);
    expect(await canClose).toBe(true);
    expect(service.notice()).toBeNull();
  });

  it("closes tabs together once every close check allows it, telling so just before, and closes none when one refuses", async () => {
    const asked: string[] = [];
    const told: (readonly string[])[] = [];
    let canClose = false;
    service.register("notes.note", t => {
      asked.push(t);
      return Promise.resolve(t === "plan" || canClose);
    });
    const closing = (): void => {
      told.push(openTabs());
    };

    await service.closeTogetherAsync([plan, todo, settings], closing);
    const refused = [openTabs(), [...told], [...asked]];
    canClose = true;
    await service.closeTogetherAsync([plan, todo, settings], closing);

    expect(refused).toEqual([[plan.key, todo.key, settings.key], [], ["plan", "todo"]]);
    expect([openTabs(), told]).toEqual([[], [[plan.key, todo.key, settings.key]]]);
  });

  it("leaves a tab that closed while the others were asked out of the ones it closes together", async () => {
    service.register("notes.note", () => {
      layout.close(plan);
      return Promise.resolve(true);
    });
    await service.closeTogetherAsync([plan, todo], () => undefined);

    expect(openTabs()).toEqual([settings.key]);
  });
});
