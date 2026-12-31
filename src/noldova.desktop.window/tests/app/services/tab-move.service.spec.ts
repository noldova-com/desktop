/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DockSide } from "../../../src/app/enums/dock-side";
import "@noldova/context.core";
import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { type JsonObject, JsonReader } from "@noldova/context.json";
import { WebViewSleepAnswer } from "@noldova/desktop.protocol";

import { PanelEdge } from "../../../src/app/enums/panel-edge";
import { TabSaveTimeoutException } from "../../../src/app/exceptions/tab-save-timeout.exception";
import { TabSetColor } from "../../../src/app/enums/tab-set-color";
import type { IDocumentOptions } from "../../../src/app/interfaces/i-document-options";
import type { IWindowPart } from "../../../src/app/interfaces/i-window-part";
import { BuildTokens } from "../../../src/app/models/build-tokens";
import { Confirmation } from "../../../src/app/models/confirmation";
import { DocumentHeading } from "../../../src/app/models/document-heading";
import { DocumentLook } from "../../../src/app/models/document-look";
import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { Layout } from "../../../src/app/models/layout/layout";
import type { Tab } from "../../../src/app/models/layout/tab";
import { ViewRegistry } from "../../../src/app/models/layout/view-registry";
import { SplitDropTarget } from "../../../src/app/models/layout/split-drop-target";
import { TabDropTarget } from "../../../src/app/models/layout/tab-drop-target";
import { TabPairDropTarget } from "../../../src/app/models/layout/tab-pair-drop-target";
import { ListedConfirmation } from "../../../src/app/models/listed-confirmation";
import { WindowPartContext } from "../../../src/app/models/window-part-context";
import { WindowPartSource } from "../../../src/app/models/window-part-source";
import { WindowPoint } from "../../../src/app/models/window-point";
import { CommandService } from "../../../src/app/services/command.service";
import { ConfirmationService } from "../../../src/app/services/confirmation.service";
import { DocumentInstancesService } from "../../../src/app/services/document-instances.service";
import { DocumentOpenerService } from "../../../src/app/services/document-opener.service";
import { LayoutReader } from "../../../src/app/services/layout.reader";
import type { LayoutService } from "../../../src/app/services/layout.service";
import { MenuService } from "../../../src/app/services/menu.service";
import { ShellCommandsService } from "../../../src/app/services/shell-commands.service";
import { TabDragService } from "../../../src/app/services/tab-drag.service";
import { TabLabelService } from "../../../src/app/services/tab-label.service";
import { TabMoveService } from "../../../src/app/services/tab-move.service";
import { TabSetService } from "../../../src/app/services/tab-set.service";
import { TabWindowMenuService } from "../../../src/app/services/tab-window-menu.service";
import { WebViewService } from "../../../src/app/services/web-view.service";
import { WindowPartHostService } from "../../../src/app/services/window-part-host.service";
import { LayoutFixture } from "../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../fixtures/layout-service.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("TabMoveService", () => {
  const { plan, todo, settings, files } = LayoutFixture;
  const list = new DocumentTab("notes.note", "list");
  const registry = LayoutFixture.createRegistry();
  const point = new WindowPoint(900, 300);
  const grab = new WindowPoint(40, 12);
  let bridge: PreloadBridgeFixture;
  let layout: LayoutService;
  let service: TabMoveService;
  let steps: string[];
  let errors: unknown[];
  let questions: Confirmation[];
  let answers: boolean[];
  let losses: Map<string, readonly WebViewSleepAnswer[]>;

  afterEach(() => {
    vi.restoreAllMocks();
    PreloadBridgeFixture.remove();
  });

  async function startAsync(tabs: readonly DocumentTab[] = [plan, todo, list], isManyWindows: boolean = true): Promise<void> {
    bridge = PreloadBridgeFixture.install();
    bridge.isManyWindows = isManyWindows;
    [steps, errors, questions, answers] = [[], [], [], []];
    losses = new Map();
    TestBed.configureTestingModule({ providers: [
      { provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs: true, tabStyle: "browser" } },
      { provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } },
      { provide: ConfirmationService, useValue: { confirmAsync: (question: Confirmation) => {
        questions.push(question);
        return Promise.resolve(answers.shift() ?? false);
      } } }
    ] });
    layout = await LayoutServiceFixture.prepareAsync(registry, tabs.reduce((current, t) => current.openDocument(t), Layout.createDefault(registry)));
    service = TestBed.inject(TabMoveService);
    const views = TestBed.inject(WebViewService);
    vi.spyOn(views, "setLeaving").mockImplementation((tab, isLeaving) => void steps.push(`${isLeaving ? "leaving" : "left"} ${String(tab.instance)}`));
    vi.spyOn(views, "withdrawOf").mockImplementation(tab => void steps.push(`views end ${String(tab.instance)}`));
    vi.spyOn(views, "findMoveLossesAsync").mockImplementation(tab => Promise.resolve(losses.get(String(tab.instance)) ?? []));
    service.onLeaving("notes.note", t => {
      steps.push(`listener ${t}`);
      return Promise.resolve();
    });
    const moveTabs = bridge.moveTabs.bind(bridge);
    vi.spyOn(bridge, "moveTabs").mockImplementation(move => {
      steps.push("move");
      return moveTabs(move);
    });
    TestBed.inject(TabWindowMenuService);
    TestBed.inject(CommandService).setCommands(TestBed.inject(ShellCommandsService).commands);
  }

  function titleOf(instance: string): string {
    return TestBed.inject(TabLabelService).of(new DocumentTab("notes.note", instance)).title;
  }

  function documents(): readonly Tab[] {
    return layout.layout().documentGroups.flatMap(t => t.tabs);
  }

  async function moveAsync(tab: Tab, window?: string): Promise<void> {
    await service.commands[0]?.runAsync({ tab: tab.key, ...Object.isUndefined(window) ? {} : { window } });
  }

  async function dropAsync(tabs: readonly Tab[], setId: string | null = null): Promise<void> {
    service.drop(tabs, setId, point, grab);
    await vi.waitFor(() => expect(bridge.tabMoves.length + bridge.windowMoves.length + errors.length).toBeGreaterThan(0));
    await vi.waitFor(() => expect(service.canCarry([list])).toBe(true));
  }

  function tabsOf(saved: unknown): readonly string[] {
    return LayoutReader.read(saved, new Map()).documentGroups.flatMap(t => t.tabs).map(t => t.key);
  }

  function windowMenu(tab: Tab): readonly string[] {
    return TestBed.inject(MenuService).resolve("desktop.tabWindows", { tab: tab.key }).flatMap(t => t.rows).map(t => t.title);
  }

  function arrival(tabs: readonly DocumentTab[], extra: JsonObject = {}): JsonObject {
    return { id: "7", point: null, set: null, tabs: tabs.map(t => ({ name: t.name, instance: t.instance ?? null, title: `Title of ${String(t.instance)}`, image: null, imageGlyph: null })), ...extra };
  }

  it("offers a new window and each open one by its title in a tab's menu, and not a new one for the window's only tab", async () => {
    await startAsync();
    const alone = windowMenu(plan);
    bridge.changeOtherWindows([{ key: "w2", title: "Trip" }, { key: "w3", title: " " }]);
    const all = [windowMenu(plan), windowMenu(files)];
    TestBed.resetTestingModule();
    await startAsync([plan]);
    bridge.changeOtherWindows([{ key: "w2", title: "Trip" }]);

    expect(alone).toEqual(["New window"]);
    expect(all).toEqual([["New window", "Trip", "Untitled window"], []]);
    expect(windowMenu(plan)).toEqual(["Trip"]);
  });

  it("carries only documents a module lets go of, in an app with many windows", async () => {
    await startAsync();
    const carried = [[plan], [plan, todo], [], [files], [settings], [plan, settings]].map(t => service.canCarry(t));
    const stop = service.onLeaving("notes.other", () => Promise.resolve());
    const other = new DocumentTab("notes.other", "1");
    const before = service.canCarry([other]);
    stop();
    const after = service.canCarry([other]);
    TestBed.resetTestingModule();
    await startAsync([plan, todo], false);

    expect(carried).toEqual([true, true, false, false, false, false]);
    expect([before, after]).toEqual([true, false]);
    expect([service.canCarry([plan]), windowMenu(plan)]).toEqual([false, []]);
  });

  it("lets the module and the views go before a tab moves to a new window, and closes it here after", async () => {
    await startAsync();
    TestBed.inject(TabLabelService).setTitle(plan, "Garden plan");
    bridge.changeOtherWindows([]);
    await moveAsync(plan);

    expect(steps).toEqual(["leaving plan", "listener plan", "move", "views end plan", "left plan"]);
    expect(bridge.tabMoves).toEqual([expect.objectContaining({
      window: null, isNewWindow: true, x: Math.round(window.screenX + 180), y: Math.round(window.screenY + 80), set: null,
      tabs: [{ name: "notes.note", instance: "plan", title: "Garden plan", losses: [], image: null, imageGlyph: null }],
      layout: expect.objectContaining({ titles: { [plan.key]: "Garden plan" }, looks: { [plan.key]: { image: null, imageGlyph: null } } })
    })]);
    expect([documents(), bridge.windowActions, questions, errors]).toEqual([[todo, list], [], [], []]);
  });

  it("moves a tab to the chosen window, and closes this window once its last tab has left", async () => {
    await startAsync([plan]);
    await moveAsync(plan);
    const withoutWindow = bridge.tabMoves.length;
    await moveAsync(plan, "w2");

    expect(withoutWindow).toBe(0);
    expect(bridge.tabMoves).toEqual([expect.objectContaining({ window: "w2", isNewWindow: false })]);
    expect([documents(), bridge.windowActions]).toEqual([[], ["Close"]]);
  });

  it("saves the layout without a moved tab as soon as the tab has gone", async () => {
    await startAsync();
    const write = vi.spyOn(bridge, "writeLayout");
    await moveAsync(plan, "w2");

    expect(write.mock.calls.map(t => t[0])).toEqual([expect.objectContaining(layout.layout().toJson())]);
    expect(documents()).toEqual([todo, list]);
  });

  it("leaves the tabs, their views, split, order, group, selection and pictures as they are when the other window doesn't take them", async () => {
    await startAsync();
    const labels = TestBed.inject(TabLabelService);
    TestBed.inject(TabSetService).create([plan, todo], "Trip", TabSetColor.Red);
    layout.place(list, new SplitDropTarget(layout.layout().documents.id, PanelEdge.Right));
    layout.activate(todo);
    labels.setLook(list, DocumentLook.none.updated({ imageGlyph: "folder" }));
    const before = [layout.layout(), layout.tabSets()];
    const look = labels.lookOf(list);
    bridge.areTabsTaken = false;
    await moveAsync(list, "w2");
    await moveAsync(plan, "w2");

    expect([layout.layout(), layout.tabSets()]).toEqual(before);
    expect(layout.layout()).toBe(before[0]);
    expect([labels.lookOf(list), steps.filter(t => t.startsWith("views end")), bridge.windowActions]).toEqual([look, [], []]);
    expect(steps.filter(t => t.startsWith("left"))).toEqual(["left list", "left plan"]);
  });

  it("keeps a tab here when its module fails to let it go, and says so", async () => {
    await startAsync();
    const failure = new Error("The page has not been kept.");
    service.onLeaving("notes.note", () => Promise.reject(failure));
    await dropAsync([plan]);

    expect([errors, bridge.tabMoves, documents()]).toEqual([[failure], [], [plan, todo, list]]);
  });

  it.each(["the second module fails", "the second module stops listening", "the second tab closes"])("leaves every tab of a group open and untouched when %s meanwhile", async way => {
    await startAsync();
    const other = new DocumentTab("notes.other", "1");
    layout.setRegistry(new ViewRegistry(registry.views, ["notes.note", "notes.other", "desktop.settings"]));
    layout.openDocument(other);
    const set = TestBed.inject(TabSetService).create([plan, other], "Trip", TabSetColor.Red);
    const failure = new Error("The page has not been kept.");
    const closed = vi.spyOn(layout, "closeTabs");
    const stop = service.onLeaving("notes.other", () => way === "the second module fails" ? Promise.reject(failure) : Promise.resolve());
    service.onLeaving("notes.note", () => {
      if (way === "the second module stops listening")
        stop();
      else if (way === "the second tab closes")
        layout.close(other);
      return Promise.resolve();
    });
    service.drop([plan, other], set, point, grab);
    await vi.waitFor(() => expect(steps).toContain("left 1"));
    await vi.waitFor(() => expect(service.canCarry([plan])).toBe(true));

    expect(steps).toEqual(["leaving plan", "leaving 1", "left plan", "left 1"]);
    expect([bridge.tabMoves, errors]).toEqual([[], way === "the second module fails" ? [failure] : []]);
    expect(documents()).toEqual([plan, ...way === "the second tab closes" ? [] : [other], todo, list]);
    expect(closed.mock.calls.flatMap(t => t[0]).filter(t => t.equals(plan))).toEqual([]);
  });

  it.each<[readonly WebViewSleepAnswer[], string]>([
    [[WebViewSleepAnswer.TypedText], "Text you typed there is lost."],
    [[WebViewSleepAnswer.DevicesInUse], "A call or a recording in it ends."],
    [[WebViewSleepAnswer.Sending], "What it is sending now may not arrive."],
    [[WebViewSleepAnswer.UnsavedPdf], "What you changed in the PDF is lost."],
    [[WebViewSleepAnswer.SavedPage], "It shows a file, which you choose there again, and text you typed in it is lost."],
    [[WebViewSleepAnswer.Unclear], "The page doesn’t answer, so text you typed there may be lost."],
    [[WebViewSleepAnswer.TypedText, WebViewSleepAnswer.SavedPage], "It shows a file, which you choose there again, and text you typed in it is lost."],
    [[WebViewSleepAnswer.TypedText, WebViewSleepAnswer.Unclear, WebViewSleepAnswer.SavedPage], "The page doesn’t answer. It shows a file, which you choose there again, and text you typed in it is lost."],
    [[WebViewSleepAnswer.Unclear, WebViewSleepAnswer.TypedText], "The page doesn’t answer. Text you typed there is lost."],
    [[WebViewSleepAnswer.Unclear, WebViewSleepAnswer.SavedPage], "The page doesn’t answer. It shows a file, which you choose there again, and text you typed in it is lost."]
  ])("asks before a move that would lose something: %s", async (risks, loss) => {
    await startAsync();
    TestBed.inject(TabLabelService).setTitle(plan, "Garden plan");
    losses.set("plan", risks);
    await moveAsync(plan, "w2");
    const refused = [bridge.tabMoves.length, steps.length, documents().length];
    answers.push(true);
    await moveAsync(plan, "w2");

    expect(refused).toEqual([0, 0, 3]);
    expect([bridge.tabMoves.length, documents()]).toEqual([1, [todo, list]]);
    expect(questions.map(t => [t.title, t.text, t.confirmLabel])).toEqual(Array.from({ length: 2 }, () => ["Move the tab to another window?", `“Garden plan” loads again in the other window. ${loss}`, "Move"]));
  });

  it("asks once about everything every tab would lose, and tells the main process what the person agreed to", async () => {
    await startAsync([plan, todo, list]);
    const set = TestBed.inject(TabSetService).create([plan, todo, list], "Trip", TabSetColor.Red);
    layout.openDocument(settings);
    bridge.isDownloading = true;
    losses.set("plan", [WebViewSleepAnswer.DevicesInUse, WebViewSleepAnswer.TypedText]);
    losses.set("list", [WebViewSleepAnswer.Unclear]);
    answers.push(true);
    await dropAsync([plan, todo, list], set);

    const [planTitle, listTitle] = [titleOf("plan"), titleOf("list")];
    expect(questions).toEqual([new ListedConfirmation("Move the tabs to another window?", "These tabs load again there:", [
      { name: planTitle, text: "a call or a recording ends, and text you typed is lost." },
      { name: listTitle, text: "text you typed may be lost, as the page doesn’t answer." }
    ], null, "Move")]);
    expect(bridge.tabMoves).toEqual([expect.objectContaining({ tabs: [["DevicesInUse", "TypedText"], [], ["Unclear"]].map(t => expect.objectContaining({ losses: t })) })]);
  });

  it.each<[string, readonly WebViewSleepAnswer[], string]>([
    ["text", [WebViewSleepAnswer.TypedText], "text you typed is lost."],
    ["what a page sends", [WebViewSleepAnswer.Sending], "what it is sending now may not arrive."],
    ["a device and a changed PDF", [WebViewSleepAnswer.DevicesInUse, WebViewSleepAnswer.UnsavedPdf], "a call or a recording ends, and what you changed in the PDF is lost."],
    ["a saved page with text, said once", [WebViewSleepAnswer.SavedPage, WebViewSleepAnswer.TypedText], "you choose its file again, and text you typed is lost."],
    ["a page that doesn't answer", [WebViewSleepAnswer.Unclear], "text you typed may be lost, as the page doesn’t answer."],
    ["a page that doesn't answer and a changed PDF", [WebViewSleepAnswer.Unclear, WebViewSleepAnswer.UnsavedPdf], "text you typed may be lost, as the page doesn’t answer, and what you changed in the PDF is lost."],
    ["a page that doesn't answer beside typed text", [WebViewSleepAnswer.TypedText, WebViewSleepAnswer.Unclear], "text you typed is lost, and the page doesn’t answer."],
    ["a saved page that doesn't answer", [WebViewSleepAnswer.Unclear, WebViewSleepAnswer.SavedPage], "the page doesn’t answer, you choose its file again, and text you typed is lost."],
    ["three things", [WebViewSleepAnswer.DevicesInUse, WebViewSleepAnswer.Sending, WebViewSleepAnswer.TypedText], "a call or a recording ends, what it is sending now may not arrive, and text you typed is lost."]
  ])("says in a tab's row what it loses: %s", async (_, risks, text) => {
    await startAsync([plan, list]);
    layout.openDocument(settings);
    losses.set("plan", risks);
    losses.set("list", [WebViewSleepAnswer.TypedText]);
    answers.push(true);
    await dropAsync([plan, list], TestBed.inject(TabSetService).create([plan, list], "Trip", TabSetColor.Red));

    expect(questions).toEqual([expect.objectContaining({ rows: [{ name: titleOf("plan"), text }, { name: titleOf("list"), text: "text you typed is lost." }] })]);
  });

  it("asks in one sentence when only one of several tabs loses something", async () => {
    await startAsync([plan, list]);
    layout.openDocument(settings);
    losses.set("list", [WebViewSleepAnswer.TypedText]);
    answers.push(true);
    await dropAsync([plan, list], TestBed.inject(TabSetService).create([plan, list], "Trip", TabSetColor.Red));

    expect(questions).toEqual([new Confirmation("Move the tabs to another window?", `“${titleOf("list")}” loads again in the other window. Text you typed there is lost.`, "Move")]);
  });

  it("says below the rows that a download stops as the window's last tabs leave", async () => {
    await startAsync([plan, list]);
    bridge.isDownloading = true;
    bridge.isOverOther = true;
    losses.set("plan", [WebViewSleepAnswer.TypedText]);
    losses.set("list", [WebViewSleepAnswer.TypedText]);
    answers.push(true);
    await dropAsync([plan, list], TestBed.inject(TabSetService).create([plan, list], "Trip", TabSetColor.Red));

    expect(questions).toEqual([expect.objectContaining({ note: "This window closes once its last tab has moved, and a download that isn’t finished stops." })]);
  });

  it.each([
    ["another tab opens before the answer", false, []],
    ["the other tab closes before the answer", false, ["Close"]],
    ["the other tab closes before the answer", true, []],
    ["another tab opens while the window saves", false, []],
    ["another tab opens while the window asks for its downloads", false, []]
  ])("closes only a window that is empty at that moment: %s, with a download %s", async (way, isDownloading, actions) => {
    const isLast = way !== "the other tab closes before the answer";
    await startAsync(isLast ? [plan] : [plan, todo]);
    bridge.isDownloading = isDownloading;
    vi.spyOn(bridge, "moveTabs").mockImplementation(() => {
      if (way === "another tab opens before the answer")
        layout.openDocument(list);
      else if (!isLast)
        layout.close(todo);
      return Promise.resolve(true);
    });
    if (way === "another tab opens while the window asks for its downloads")
      vi.spyOn(bridge, "hasActiveDownloads").mockImplementation(() => {
        if (documents().length === 0)
          layout.openDocument(list);
        return Promise.resolve(false);
      });
    if (way === "another tab opens while the window saves")
      vi.spyOn(layout, "saveAsync").mockImplementation(() => {
        layout.openDocument(list);
        return Promise.resolve(true);
      });
    await moveAsync(plan, "w2");

    expect([documents(), bridge.windowActions]).toEqual([isLast ? [list] : [], actions]);
  });

  it.each([[true, false, [todo, list], [plan]], [false, false, [todo, list], [plan]], [false, true, [plan, todo, list], []]] as const)(
    "never closes a moving tab before the main process has decided, so none opens in its place: taken %s, opened again %s", async (isTaken, isReopened, left, told) => {
      await startAsync();
      const during: (readonly Tab[])[] = [];
      vi.spyOn(bridge, "moveTabs").mockImplementation(() => {
        layout.close(plan);
        during.push(documents());
        if (isReopened)
          layout.openDocument(plan);
        during.push([...layout.frozen()].map(() => plan));
        return Promise.resolve(isTaken);
      });
      const closed: Tab[] = [];
      layout.onClosed(tabs => closed.push(...tabs));
      await moveAsync(plan, "w2");

      expect(during).toEqual([[plan, todo, list], [plan]]);
      expect([documents(), [...layout.frozen()]]).toEqual([left, []]);
      expect(steps.filter(t => t.startsWith("views end"))).toEqual(isTaken ? ["views end plan"] : []);
      expect(closed).toEqual(told);
    });

  it.each([["is taken away", "first"], ["is replaced", "first"], ["is taken away", "second"], ["is replaced", "second"]])("keeps the tabs when a module's listener %s while the %s one saves", async (way, during) => {
    await startAsync();
    const other = new DocumentTab("notes.other", "1");
    layout.setRegistry(new ViewRegistry(registry.views, ["notes.note", "notes.other", "desktop.settings"]));
    layout.openDocument(other);
    const set = TestBed.inject(TabSetService).create([plan, other], "Trip", TabSetColor.Red);
    const changeAsync = (isNow: boolean): Promise<void> => {
      if (isNow && way === "is replaced")
        service.onLeaving("notes.note", () => Promise.resolve());
      else if (isNow)
        stop();
      return Promise.resolve();
    };
    const stop = service.onLeaving("notes.note", () => changeAsync(during === "first"));
    service.onLeaving("notes.other", () => changeAsync(during === "second"));
    service.drop([plan, other], set, point, grab);
    await vi.waitFor(() => expect(steps).toContain("left 1"));

    expect([bridge.tabMoves, documents(), errors]).toEqual([[], [plan, other, todo, list], []]);
  });

  it("keeps a tab whose module doesn't finish saving it in time, and says so", async () => {
    await startAsync();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      service.onLeaving("notes.note", () => new Promise(() => undefined));
      const moving = moveAsync(plan, "w2").catch((error: unknown) => errors.push(error));
      await vi.advanceTimersByTimeAsync(3_999);
      const early = [...layout.frozen()];
      await vi.advanceTimersByTimeAsync(1);
      await moving;

      expect([early, [...layout.frozen()], bridge.tabMoves, documents()]).toEqual([[plan.key], [], [], [plan, todo, list]]);
      expect(errors).toEqual([new TabSaveTimeoutException("notes")]);
    }
    finally {
      vi.useRealTimers();
    }
  });

  it("neither moves nor opens again a tab that closed while its module let it go", async () => {
    await startAsync();
    service.onLeaving("notes.note", () => {
      layout.close(plan);
      return Promise.resolve();
    });
    await moveAsync(plan, "w2");

    expect([bridge.tabMoves, documents(), errors]).toEqual([[], [todo, list], []]);
  });

  it("moves nothing more while one move runs, and says when the main process can't follow a drag", async () => {
    await startAsync();
    const failure = new Error("The main process is gone.");
    service.drop([plan], null, point, grab);
    service.drop([todo], null, point, grab);
    await vi.waitFor(() => expect(service.canCarry([list])).toBe(true));
    await vi.waitFor(() => expect(bridge.tabMoves).toHaveLength(1));
    await vi.waitFor(() => expect(documents()).toEqual([todo, list]));
    vi.spyOn(bridge, "dragTabs").mockRejectedValue(failure);
    service.over(point, null);
    await vi.waitFor(() => expect(errors).toEqual([failure]));

    expect(bridge.tabMoves).toHaveLength(1);
  });

  it("asks before the last tab leaves a window with a download that still runs, and not while other tabs stay", async () => {
    await startAsync([plan, todo]);
    bridge.isDownloading = true;
    await moveAsync(todo, "w2");
    const asked = questions.length;
    await moveAsync(plan, "w2");
    const kept = documents();
    answers.push(true);
    await moveAsync(plan, "w2");

    expect([asked, kept]).toEqual([0, [plan]]);
    expect(questions.map(t => t.text)).toEqual(Array.from({ length: 2 }, () => "This window closes once its last tab has moved, and a download that isn’t finished stops."));
    expect([bridge.tabMoves.length, bridge.windowActions]).toEqual([2, ["Close"]]);
  });

  it("does not move a tab that was closed while the question stood", async () => {
    await startAsync();
    losses.set("plan", [WebViewSleepAnswer.TypedText]);
    vi.spyOn(TestBed.inject(ConfirmationService), "confirmAsync").mockImplementation(() => {
      layout.close(plan);
      return Promise.resolve(true);
    });
    await moveAsync(plan, "w2");

    expect([bridge.tabMoves, documents()]).toEqual([[], [todo, list]]);
  });

  it("opens a new window with a tab dropped outside every window, moves the window of its only tab, and gives a tab dropped on another window to that one", async () => {
    await startAsync();
    await dropAsync([plan]);
    bridge.isOverOther = true;
    await dropAsync([todo]);
    const last = bridge.tabMoves.length;
    TestBed.resetTestingModule();
    const moves = bridge.tabMoves;
    await startAsync([list]);
    await dropAsync([list]);

    expect(last).toBeGreaterThan(0);
    expect(moves).toEqual([expect.objectContaining({ x: 900, y: 300, window: null, isNewWindow: true }), expect.objectContaining({ window: null, isNewWindow: false })]);
    expect([bridge.windowMoves, bridge.tabMoves, bridge.tabPoints.at(-1), documents()]).toEqual([[[860, 288]], [], null, [list]]);
  });

  it("leaves the tab of a module that is off in its group here, moves the window of its only shown tab, and keeps it open once that tab moved to another", async () => {
    await startAsync([plan, settings]);
    const id = TestBed.inject(TabSetService).create([plan, settings], "Trip", TabSetColor.Red);
    layout.setRegistry(new ViewRegistry(registry.views, ["notes.note"]));
    bridge.changeOtherWindows([{ key: "w2", title: "Home" }]);
    const offered = windowMenu(plan);
    await dropAsync([plan], id);
    const whole = [bridge.windowMoves.length, bridge.tabMoves.length, documents()];
    bridge.isOverOther = true;
    service.drop([plan], id, point, grab);
    await vi.waitFor(() => expect(documents()).toEqual([settings]));
    await vi.waitFor(() => expect(service.canCarry([list])).toBe(true));

    expect([offered, whole]).toEqual([["Home"], [1, 0, [plan, settings]]]);
    expect(bridge.tabMoves).toEqual([expect.objectContaining({ set: { name: "Trip", color: TabSetColor.Red }, tabs: [expect.objectContaining({ instance: "plan" })] })]);
    expect([layout.tabSets().sets.map(t => [t.id, t.keys]), bridge.windowActions]).toEqual([[[id, [settings.key]]], []]);
  });

  it("does not move a tab whose module went off while the question stood", async () => {
    await startAsync();
    losses.set("plan", [WebViewSleepAnswer.TypedText]);
    vi.spyOn(TestBed.inject(ConfirmationService), "confirmAsync").mockImplementation(() => {
      layout.setRegistry(new ViewRegistry(registry.views, ["desktop.settings"]));
      return Promise.resolve(true);
    });
    await moveAsync(plan, "w2");

    expect([bridge.tabMoves, documents()]).toEqual([[], [plan, todo, list]]);
  });

  it("takes a whole group along with its name and color", async () => {
    await startAsync();
    const id = TestBed.inject(TabSetService).create([plan, todo], "Trip", TabSetColor.Red);
    await dropAsync([plan, todo], id);

    expect(bridge.tabMoves).toEqual([expect.objectContaining({
      set: { name: "Trip", color: TabSetColor.Red },
      layout: expect.objectContaining({ tabSets: [expect.objectContaining({ id, name: "Trip", color: TabSetColor.Red, tabs: [plan.key, todo.key] })] })
    })]);
    expect([documents(), layout.tabSets().sets]).toEqual([[list], []]);
  });

  it("opens arriving tabs in order at the place they were dropped, with their titles and group, and shows that place before", async () => {
    await startAsync([plan]);
    const arriving = TestBed.inject(TabDragService);
    const target = new TabDropTarget(layout.layout().documents.id, 0, null);
    const shown = vi.spyOn(arriving, "showArriving").mockReturnValue(target);
    bridge.dragTabsOver({ x: 30, y: 10, isSet: true });
    bridge.dragTabsOver(null);
    const points = shown.mock.calls.map(t => t.slice(1));
    bridge.bringTabs(arrival([todo, list], { point: { x: 30, y: 10 }, set: { name: "Trip", color: TabSetColor.Red } }));
    await vi.waitFor(() => expect(bridge.tabAnswers).toHaveLength(1));

    expect(points).toEqual([[new WindowPoint(30, 10), true], [null, false]]);
    expect(shown.mock.calls[2]?.slice(1)).toEqual([new WindowPoint(30, 10), true]);
    expect([documents(), layout.layout().documents.active]).toEqual([[todo, list, plan], todo]);
    expect(layout.tabSets().sets.map(t => [t.name, t.color, t.keys])).toEqual([["Trip", TabSetColor.Red, [todo.key, list.key]]]);
    expect([TestBed.inject(TabLabelService).titleOf(list), bridge.tabAnswers]).toEqual(["Title of list", [["7", true]]]);
  });

  it("answers with the layout that holds the arriving tabs, and shows and saves nothing of them until the main process has decided", async () => {
    await startAsync([plan]);
    let decide: (isTaken: boolean) => void = () => undefined;
    const answer = vi.spyOn(bridge, "answerTabsArrived").mockReturnValue(new Promise(resolve => {
      decide = resolve;
    }));
    const write = vi.spyOn(bridge, "writeLayout");
    bridge.bringTabs(arrival([todo, list]));
    await vi.waitFor(() => expect(answer).toHaveBeenCalledTimes(1));
    const sent = answer.mock.calls[0]?.[1];
    layout.openDocument(settings);
    const saving = layout.saveAsync();
    window.dispatchEvent(new Event("pagehide"));
    const during = [documents(), write.mock.calls.map(t => [tabsOf(t[0]), tabsOf(t[1]), t[2]])];
    decide(true);
    await saving;

    expect(tabsOf(sent)).toEqual([plan, todo, list].map(t => t.key));
    expect(during).toEqual([[plan, settings], [[[plan, settings, todo, list].map(t => t.key), [plan, settings].map(t => t.key), "7"]]]);
    expect([documents(), layout.layout().documents.active, answer.mock.calls.length, errors]).toEqual([[plan, settings, todo, list], settings, 1, []]);
  });

  it.each([
    ["on the middle of a tab", true], ["on the middle of a tab", false], ["into the split that isn't active", true], ["into the split that isn't active", false],
    ["beside a maximized dock", true], ["beside a maximized dock", false], ["as a group", true], ["as a group", false]
  ] as const)("changes nothing in this window before the main process has decided, and nothing at all when it refuses: %s, taken %s", async (way, isTaken) => {
    await startAsync([plan, settings]);
    const split = layout.layout().documents.id;
    if (way === "into the split that isn't active") {
      layout.place(settings, new SplitDropTarget(split, PanelEdge.Right));
      layout.activate(settings);
    }
    if (way === "beside a maximized dock") {
      layout.openView(files);
      layout.toggleMaximized(DockSide.Left);
    }
    const target = way === "beside a maximized dock" ? null : way === "on the middle of a tab" ? new TabPairDropTarget(split, 1, plan) : new TabDropTarget(split, 1, null);
    vi.spyOn(TestBed.inject(TabDragService), "showArriving").mockReturnValue(target);
    const changes = vi.fn();
    layout.onChange(changes);
    const shown = (): readonly unknown[] => [layout.layout(), layout.tabSets(), layout.currentGroup().id, layout.revealed(), changes.mock.calls.length];
    const before = shown();
    let during: readonly unknown[] = [];
    vi.spyOn(bridge, "answerTabsArrived").mockImplementation((_, sent) => {
      during = shown();
      return Promise.resolve(!Object.isNull(sent) && isTaken);
    });
    const held = vi.spyOn(layout, "holdSavesAsync");
    bridge.bringTabs(arrival([todo], way === "as a group" ? { set: { name: "Trip", color: TabSetColor.Red } } : {}));
    await vi.waitFor(() => expect(held).toHaveBeenCalledOnce());
    await held.mock.results[0]?.value;

    expect(during).toEqual(before);
    if (!isTaken) {
      expect(shown()).toEqual(before);
      expect(TestBed.inject(TabLabelService).lookOf(todo)).toBe(DocumentLook.none);
      return;
    }
    expect([layout.layout().groupOf(todo)?.id, layout.layout().group(split)?.active, layout.layout().maximizedSide]).toEqual([split, todo, null]);
    expect(layout.tabSets().sets.map(t => t.keys)).toEqual(way === "on the middle of a tab" ? [[plan.key, todo.key]] : way === "as a group" ? [[todo.key]] : []);
  });

  it.each([true, false])("keeps what the person did while the main process decided, the drop target closed and another split selected, on page hide too: taken %s", async isTaken => {
    await startAsync([plan, settings]);
    layout.place(settings, new SplitDropTarget(layout.layout().documents.id, PanelEdge.Right));
    layout.activate(plan);
    vi.spyOn(TestBed.inject(TabDragService), "showArriving").mockReturnValue(new TabPairDropTarget(layout.layout().documents.id, 1, plan));
    let decide: (isTaken: boolean) => void = () => undefined;
    const answer = vi.spyOn(bridge, "answerTabsArrived").mockReturnValueOnce(new Promise(resolve => {
      decide = resolve;
    }));
    const write = vi.spyOn(bridge, "writeLayout");
    const held = vi.spyOn(layout, "holdSavesAsync");
    bridge.bringTabs(arrival([todo, list]));
    await vi.waitFor(() => expect(answer).toHaveBeenCalledOnce());
    layout.close(plan);
    layout.activate(settings);
    const left = layout.layout();
    window.dispatchEvent(new Event("pagehide"));
    const [ifTaken, ifRefused] = write.mock.calls[0] ?? [];
    decide(isTaken);
    await held.mock.results[0]?.value;

    expect(ifRefused).toEqual(expect.objectContaining(left.toJson()));
    expect([tabsOf(ifTaken), LayoutReader.read(ifTaken).documents.active]).toEqual([[settings, todo, list].map(t => t.key), settings]);
    expect([documents(), layout.layout().documents.active, layout.tabSets().sets]).toEqual([isTaken ? [settings, todo, list] : [settings], settings, []]);
    if (!isTaken)
      expect(layout.layout()).toBe(left);
  });

  it.each([[[plan]], [[]]])("leaves a dock maximized that the person maximized while the main process decided, on page hide too, over the documents %j", async before => {
    await startAsync(before);
    layout.openView(files);
    const write = vi.spyOn(bridge, "writeLayout");
    vi.spyOn(bridge, "answerTabsArrived").mockImplementation(() => {
      layout.toggleMaximized(DockSide.Left);
      window.dispatchEvent(new Event("pagehide"));
      return Promise.resolve(true);
    });
    bridge.bringTabs(arrival([todo]));
    await vi.waitFor(() => expect(documents()).toEqual([...before, todo]));
    const hidden = LayoutReader.read(write.mock.calls[0]?.[0]);

    expect([layout.layout(), hidden].map(t => [t.maximizedSide, t.documents.active])).toEqual([0, 1].map(() => [DockSide.Left, before[0] ?? todo]));
    expect(hidden.documents.tabs).toEqual([...before, todo]);
  });

  it.each([
    ["before it may take them", true], ["before it may take them", false], ["while an earlier save still runs", true], ["while an earlier save still runs", false], ["before the offer ends", false]
  ] as const)("opens an arriving tab that a module asks for only once the move is decided: %s, taken %s", async (time, isTaken) => {
    await startAsync([plan]);
    const order: string[] = [];
    layout.onChange((_, to) => order.push(...to.isOpen(todo) ? ["opened"] : []));
    let write: (answer: unknown) => void = () => undefined;
    vi.spyOn(bridge, "writeLayout").mockReturnValueOnce(new Promise(resolve => {
      write = resolve;
    }));
    vi.spyOn(bridge, "claimTabsArrived").mockImplementation(() => {
      if (time !== "while an earlier save still runs")
        layout.openDocument(todo);
      return Promise.resolve(time !== "before the offer ends");
    });
    vi.spyOn(bridge, "answerTabsArrived").mockImplementation(() => {
      order.push("answered");
      return Promise.resolve(isTaken);
    });
    const held = vi.spyOn(layout, "holdSavesAsync");
    layout.openDocument(settings);
    const saving = layout.saveAsync();
    bridge.bringTabs(arrival([todo]));
    if (time !== "before the offer ends")
      await vi.waitFor(() => expect(held).toHaveBeenCalledOnce());
    if (time === "while an earlier save still runs")
      layout.openDocument(todo);
    const waiting = documents();
    write({ payload: null });
    await saving;
    await vi.waitFor(() => expect(documents()).toEqual([plan, settings, todo]));

    expect(waiting).toEqual([plan, settings]);
    expect([order[0], layout.holdsOpen(todo)]).toEqual([time === "before the offer ends" ? "opened" : "answered", false]);
  });

  it.each([
    ["asked while it may take them, and the offer ended before its copy", "claim", false, false],
    ["asked while it may take them, and the write failed", "claim", true, false],
    ["asked while it may take them, and the write went through", "claim", true, true],
    ["asked during an earlier save, and the write failed", "save", true, false],
    ["asked during an earlier save, and the write went through", "save", true, true],
    ["asked during the write, which failed", "answer", true, false],
    ["asked during the write, which went through", "answer", true, true]
  ] as const)("opens what its module left open of the waiting documents, under the name and the look it gave them last: %s", async (_, time, isClaimed, isTaken) => {
    await startAsync([plan]);
    const opener = TestBed.inject(DocumentOpenerService);
    const labels = TestBed.inject(TabLabelService);
    vi.spyOn(bridge, "readStartup").mockReturnValue(new Promise(() => undefined));
    const host = TestBed.inject(WindowPartHostService);
    vi.spyOn(host, "openDocument").mockImplementation((...t) => opener.open(...t));
    vi.spyOn(host, "keepDocument").mockImplementation((...t) => opener.keep(...t));
    vi.spyOn(host, "closeDocument").mockImplementation((...t) => opener.close(...t));
    vi.spyOn(host, "updateDocument").mockImplementation((...t) => opener.update(...t));
    const context = new WindowPartContext(new WindowPartSource("notes", [], [], ["notes.note"], [], [], [], [], () => Promise.reject<IWindowPart>(new Error("unused"))), host);
    const brought = DocumentLook.none.updated({ imageGlyph: "public" });
    const marker = { glyph: null, label: "Unsaved" };
    const open = (instance: string, options: IDocumentOptions = {}): void => context.openDocument("notes.note", instance, `Note ${instance}`, options);
    const ask = (): void => {
      for (const instance of ["gone", "again"])
        open(instance, { imageGlyph: "star", marker });
      open("other", { imageGlyph: "folder", preview: true });
      open("other");
      open("cleared");
      open("marked");
      context.keepDocument("notes.note", "other");
      context.updateDocument("notes.note", "other", { title: "Renamed" });
      context.updateDocument("notes.note", "cleared", { imageGlyph: null });
      context.updateDocument("notes.note", "marked", { marker });
      for (const instance of ["gone", "again"])
        context.closeDocument("notes.note", instance);
      open("again", { preview: true });
    };
    let write: (answer: unknown) => void = () => undefined;
    if (time === "save")
      vi.spyOn(bridge, "writeLayout").mockReturnValueOnce(new Promise(resolve => {
        write = resolve;
      }));
    vi.spyOn(bridge, "claimTabsArrived").mockImplementation(() => {
      if (time === "claim")
        ask();
      return Promise.resolve(isClaimed);
    });
    const answer = vi.spyOn(bridge, "answerTabsArrived").mockImplementation(() => {
      if (time === "answer")
        ask();
      return Promise.resolve(isTaken);
    });
    const held = vi.spyOn(layout, "holdSavesAsync");
    const gone = new DocumentTab("notes.note", "gone");
    const again = new DocumentTab("notes.note", "again");
    const other = new DocumentTab("notes.note", "other");
    const cleared = new DocumentTab("notes.note", "cleared");
    const marked = new DocumentTab("notes.note", "marked");
    const all = [gone, again, other, cleared, marked];
    layout.openDocument(settings);
    const saving = layout.saveAsync();
    bridge.bringTabs(arrival(all, { tabs: all.map(t => ({ name: t.name, instance: String(t.instance), title: `Title of ${String(t.instance)}`, ...brought.toPicture() })) }));
    if (time === "save") {
      await vi.waitFor(() => expect(held).toHaveBeenCalledOnce());
      ask();
    }
    write({ payload: null });
    await saving;
    await vi.waitFor(() => expect(layout.layout().isOpen(again) && !layout.holdsOpen(again)).toBe(true));

    expect(answer.mock.calls.length > 0).toBe(isClaimed);
    expect(all.map(t => layout.layout().isOpen(t))).toEqual([isTaken, true, true, true, true]);
    expect(layout.layout().documents.preview).toEqual(isTaken ? null : again);
    const unsaid = isTaken ? brought : DocumentLook.none;
    expect([again, other, cleared, marked].map(t => [labels.of(t).title, labels.lookOf(t)])).toEqual([
      ["Note again", unsaid], ["Renamed", DocumentLook.none.updated({ imageGlyph: "folder" })], ["Note cleared", DocumentLook.none], ["Note marked", unsaid.updated({ marker })]
    ]);
    if (isTaken)
      expect([labels.of(gone).title, labels.lookOf(gone)]).toEqual(["Title of gone", brought]);
  });

  it("keeps the moved title of a tab whose module changes only its breadcrumb meanwhile", async () => {
    await startAsync([plan]);
    const answer = vi.spyOn(bridge, "answerTabsArrived").mockImplementation(() => {
      TestBed.inject(DocumentOpenerService).update("notes", "notes.note", String(todo.instance), null, ["Garden"]);
      return Promise.resolve(true);
    });
    bridge.bringTabs(arrival([todo]));
    await vi.waitFor(() => expect(layout.layout().isOpen(todo)).toBe(true));

    expect(TestBed.inject(TabLabelService).headingOf(todo)).toEqual(new DocumentHeading("Title of todo", ["Garden"]));
    expect(answer.mock.calls.map(([, sent]) => sent?.["titles"])).toEqual([{ [todo.key]: "Title of todo" }]);
  });

  it("refuses tabs that wait for another move's decision already", async () => {
    await startAsync([plan]);
    const answer = vi.spyOn(bridge, "answerTabsArrived");
    bridge.bringTabs(arrival([todo]));
    bridge.bringTabs(arrival([list, todo], { id: "8" }));
    await vi.waitFor(() => expect(documents()).toEqual([plan, todo]));

    expect([bridge.tabClaims, answer.mock.calls.filter(([, sent]) => Object.isNull(sent))]).toEqual([["7"], [["8", null]]]);
  });

  it("opens the arriving tab beside the one it was dropped on, also when the tabs around it changed while the main process decided", async () => {
    await startAsync([plan, settings, list]);
    vi.spyOn(TestBed.inject(TabDragService), "showArriving").mockReturnValue(new TabDropTarget(layout.layout().documents.id, 2, null));
    vi.spyOn(bridge, "answerTabsArrived").mockImplementation(() => {
      layout.close(plan);
      return Promise.resolve(true);
    });
    bridge.bringTabs(arrival([todo]));
    await vi.waitFor(() => expect(documents()).toContainEqual(todo));

    expect(documents()).toEqual([settings, todo, list]);
  });

  it("takes the tabs of a second window only once the first one's are decided", async () => {
    await startAsync([plan]);
    const decisions: ((isTaken: boolean) => void)[] = [];
    const answer = vi.spyOn(bridge, "answerTabsArrived").mockImplementation((_, sent) => Object.isNull(sent) ? Promise.resolve(false) : new Promise(resolve => {
      decisions.push(resolve);
    }));
    bridge.bringTabs(arrival([todo]));
    bridge.bringTabs(arrival([list], { id: "8" }));
    await vi.waitFor(() => expect(decisions).toHaveLength(1));
    const during = documents();
    decisions[0]?.(false);
    await vi.waitFor(() => expect(decisions).toHaveLength(2));
    const after = documents();
    decisions[1]?.(true);
    await vi.waitFor(() => expect(documents()).toHaveLength(2));

    expect([during, after, documents()]).toEqual([[plan], [plan], [plan, list]]);
    expect(answer.mock.calls.flatMap(([id, sent]) => Object.isNull(sent) ? [] : [[id, sent["titles"]]])).toEqual([["7", { [todo.key]: "Title of todo" }], ["8", { [list.key]: "Title of list" }]]);
  });

  it("keeps what the person opens and closes beside the tabs while a move is decided, whichever way it ends", async () => {
    await startAsync();
    const write = vi.spyOn(bridge, "writeLayout");
    let decide: (isTaken: boolean) => void = () => undefined;
    const move = vi.spyOn(bridge, "moveTabs").mockReturnValue(new Promise(resolve => {
      decide = resolve;
    }));
    const moving = moveAsync(plan, "w2");
    await vi.waitFor(() => expect(move).toHaveBeenCalledTimes(1));
    const rest = layout.layout().close(plan).toJson();
    layout.openDocument(settings);
    layout.close(todo);
    window.dispatchEvent(new Event("pagehide"));
    const told = write.mock.calls.map(t => [...t]);
    const shown = layout.layout();
    const id = JsonReader.fromValue(move.mock.calls[0]?.[0]).readString("id");
    decide(true);
    await moving;

    expect(move.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ id: expect.stringMatching(/./), rest: expect.objectContaining(rest) }));
    expect(told).toEqual([[expect.objectContaining(shown.close(plan).toJson()), expect.objectContaining(shown.toJson()), id]]);
    expect(documents()).toEqual([list, settings]);
  });

  it.each([[true, false], [true, true], [false, false], [false, true]])("closes only the tab that moved when another preview opens while the move is decided: taken %s, behind it %s", async (isTaken, isBehind) => {
    await startAsync([todo]);
    layout.openDocument(plan, true);
    const closed: Tab[] = [];
    layout.onClosed(tabs => closed.push(...tabs));
    const heard: string[] = [];
    TestBed.inject(DocumentInstancesService).onClosed("notes.note", t => heard.push(t));
    vi.spyOn(bridge, "moveTabs").mockImplementation(() => {
      layout.openDocument(list, true, null, !isBehind);
      layout.openDocument(plan);
      TestBed.tick();
      return Promise.resolve(isTaken);
    });
    await moveAsync(plan, "w2");
    TestBed.tick();

    expect([documents(), closed, heard]).toEqual([isTaken ? [todo, list] : [todo, plan, list], isTaken ? [plan] : [], []]);
    expect(steps.filter(t => t.startsWith("views end"))).toEqual(isTaken ? ["views end plan"] : []);
  });

  it("keeps a tab whose module stops listening while the window still saves before the move", async () => {
    await startAsync();
    const stop = service.onLeaving("notes.note", () => Promise.resolve());
    let written: (answer: unknown) => void = () => undefined;
    vi.spyOn(bridge, "writeLayout").mockReturnValueOnce(new Promise(resolve => {
      written = resolve;
    }));
    const held = vi.spyOn(layout, "holdSavesAsync");
    layout.activate(todo);
    const saving = layout.saveAsync();
    const moving = moveAsync(plan, "w2");
    await vi.waitFor(() => expect(held).toHaveBeenCalledOnce());
    stop();
    written({ payload: null });
    await Promise.all([saving, moving]);

    expect([bridge.tabMoves, documents(), errors]).toEqual([[], [plan, todo, list], []]);
  });

  it("takes no tabs while its own leave", async () => {
    await startAsync([plan, todo]);
    vi.spyOn(bridge, "moveTabs").mockImplementation(() => {
      bridge.bringTabs(arrival([list]));
      return Promise.resolve(false);
    });
    await moveAsync(plan, "w2");

    expect([bridge.tabAnswers, bridge.tabClaims, documents()]).toEqual([[["7", false]], [], [plan, todo]]);
  });

  it("gives arriving tabs back with their group when their layout can't be saved", async () => {
    await startAsync([plan]);
    const before = documents();
    vi.spyOn(layout, "decideAsync").mockResolvedValue(false);
    bridge.bringTabs(arrival([todo, list], { set: { name: "Trip", color: TabSetColor.Red } }));
    await vi.waitFor(() => expect(bridge.tabAnswers).toEqual([["7", false]]));

    expect([documents(), layout.tabSets().sets, [...layout.frozen()]]).toEqual([before, [], []]);
    expect([steps, errors]).toEqual([[], []]);
  });

  it("opens no arriving tab, and tells its module nothing, when the main process says that they stay in the other window", async () => {
    await startAsync([plan]);
    bridge.isAnswerInTime = false;
    const heard: string[] = [];
    TestBed.inject(DocumentInstancesService).onClosed("notes.note", t => heard.push(t));
    bridge.bringTabs(arrival([todo]));
    await vi.waitFor(() => expect(bridge.tabAnswers).toHaveLength(2));
    TestBed.tick();

    expect(steps).toEqual([]);
    expect([bridge.tabAnswers, documents(), [...layout.frozen()], heard]).toEqual([[["7", true], ["7", false]], [plan], [], []]);
  });

  it("keeps arriving tabs when the main process can't answer any more", async () => {
    await startAsync([plan]);
    const failure = new Error("The main process is gone.");
    vi.spyOn(bridge, "answerTabsArrived").mockRejectedValue(failure);
    bridge.bringTabs(arrival([todo]));
    await vi.waitFor(() => expect(errors).toEqual([failure]));

    expect([documents(), [...layout.frozen()]]).toEqual([[plan, todo], []]);
  });

  it("gives the tabs back when it can't open them", async () => {
    await startAsync([plan]);
    const failure = new Error("The place is gone.");
    vi.spyOn(TestBed.inject(TabDragService), "showArriving").mockImplementation(() => {
      throw failure;
    });
    bridge.bringTabs(arrival([todo]));
    await vi.waitFor(() => expect(bridge.tabAnswers).toEqual([["7", false]]));

    expect([errors, documents()]).toEqual([[failure], [plan]]);
  });

  it("leaves the tab beside which a group arrives without a group", async () => {
    await startAsync([plan]);
    vi.spyOn(TestBed.inject(TabDragService), "showArriving").mockReturnValue(new TabDropTarget(layout.layout().documents.id, 1, null));
    bridge.bringTabs(arrival([todo, list], { point: { x: 30, y: 10 }, set: { name: "Trip", color: TabSetColor.Red } }));
    await vi.waitFor(() => expect(bridge.tabAnswers).toHaveLength(1));

    expect([documents(), layout.tabSets().sets.map(t => t.keys)]).toEqual([[plan, todo, list], [[todo.key, list.key]]]);
  });

  it("opens none of the tabs when it can't read one of them, or shows one by the time it may take them", async () => {
    await startAsync([plan]);
    bridge.bringTabs({ ...arrival([todo]), tabs: [arrival([todo])["tabs"], { name: "notes.note", instance: "list" }].flat() });
    await vi.waitFor(() => expect(bridge.tabAnswers).toHaveLength(1));
    vi.spyOn(bridge, "claimTabsArrived").mockImplementation(() => {
      layout.place(list, new TabDropTarget(layout.layout().documents.id, 1, null));
      return Promise.resolve(true);
    });
    bridge.bringTabs(arrival([todo, list]));
    await vi.waitFor(() => expect(bridge.tabAnswers).toHaveLength(2));

    expect([bridge.tabAnswers, documents(), errors.length]).toEqual([[["7", false], ["7", false]], [plan, list], 1]);
  });

  it("refuses tabs of which it shows one already", async () => {
    await startAsync([plan]);
    bridge.bringTabs(arrival([todo, plan]));
    await vi.waitFor(() => expect(bridge.tabAnswers).toEqual([["7", false]]));

    expect([documents(), bridge.tabClaims]).toEqual([[plan], []]);
  });

  it("opens a tab sent from the menu after the others, and refuses one it can't show", async () => {
    await startAsync([plan]);
    bridge.bringTabs(arrival([todo]));
    await vi.waitFor(() => expect(bridge.tabAnswers).toHaveLength(1));
    const looks = TestBed.inject(TabLabelService).lookOf(todo);
    bridge.bringTabs(arrival([new DocumentTab("clock.alarm", "1")]));
    bridge.bringTabs(arrival([]));
    bridge.bringTabs({ id: "8", tabs: [{ name: "notes.note" }] });

    bridge.bringTabs(arrival([list], { set: { name: "Trip", color: "Plaid" } }));
    await vi.waitFor(() => expect(bridge.tabAnswers).toHaveLength(5));

    expect([documents(), looks]).toEqual([[plan, todo, list], DocumentLook.none]);
    expect(layout.tabSets().sets.map(t => [t.name, Object.values(TabSetColor).includes(t.color)])).toEqual([["Trip", true]]);
    expect(bridge.tabAnswers.map(t => t.join(" ")).toSorted()).toEqual(["7 false", "7 false", "7 true", "7 true", "8 false"]);
    expect(errors).toHaveLength(1);
  });
});
