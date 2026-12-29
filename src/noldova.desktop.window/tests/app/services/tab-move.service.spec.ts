/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import type { JsonObject } from "@noldova/context.json";
import { WebViewSleepAnswer } from "@noldova/desktop.protocol";

import { PanelEdge } from "../../../src/app/enums/panel-edge";
import { TabSetColor } from "../../../src/app/enums/tab-set-color";
import { BuildTokens } from "../../../src/app/models/build-tokens";
import type { Confirmation } from "../../../src/app/models/confirmation";
import { DocumentLook } from "../../../src/app/models/document-look";
import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { Layout } from "../../../src/app/models/layout/layout";
import type { Tab } from "../../../src/app/models/layout/tab";
import { ViewRegistry } from "../../../src/app/models/layout/view-registry";
import { SplitDropTarget } from "../../../src/app/models/layout/split-drop-target";
import { TabDropTarget } from "../../../src/app/models/layout/tab-drop-target";
import { WindowPoint } from "../../../src/app/models/window-point";
import { CommandService } from "../../../src/app/services/command.service";
import { ConfirmationService } from "../../../src/app/services/confirmation.service";
import type { LayoutService } from "../../../src/app/services/layout.service";
import { MenuService } from "../../../src/app/services/menu.service";
import { ShellCommandsService } from "../../../src/app/services/shell-commands.service";
import { TabDragService } from "../../../src/app/services/tab-drag.service";
import { TabLabelService } from "../../../src/app/services/tab-label.service";
import { TabMoveService } from "../../../src/app/services/tab-move.service";
import { TabSetService } from "../../../src/app/services/tab-set.service";
import { TabWindowMenuService } from "../../../src/app/services/tab-window-menu.service";
import { WebViewService } from "../../../src/app/services/web-view.service";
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

  afterEach(() => {
    vi.restoreAllMocks();
    PreloadBridgeFixture.remove();
  });

  async function startAsync(tabs: readonly DocumentTab[] = [plan, todo, list], isManyWindows: boolean = true): Promise<void> {
    bridge = PreloadBridgeFixture.install();
    bridge.isManyWindows = isManyWindows;
    [steps, errors, questions, answers] = [[], [], [], []];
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
    vi.spyOn(views, "findMoveRiskAsync").mockImplementation(() => Promise.resolve(bridge.moveRisk as WebViewSleepAnswer | null));
    service.onLeaving("notes.note", t => {
      steps.push(`listener ${t}`);
      return Promise.resolve();
    });
    TestBed.inject(TabWindowMenuService);
    TestBed.inject(CommandService).setCommands(TestBed.inject(ShellCommandsService).commands);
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

    expect(steps).toEqual(["leaving plan", "listener plan", "views end plan", "left plan"]);
    expect(bridge.tabMoves).toEqual([expect.objectContaining({
      window: null, isNewWindow: true, x: Math.round(window.screenX + 180), y: Math.round(window.screenY + 80), set: null,
      tabs: [{ name: "notes.note", instance: "plan", title: "Garden plan", image: null, imageGlyph: null }],
      layout: expect.objectContaining({ titles: { [plan.key]: "Garden plan" } })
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

  it("opens a tab the other window did not take again at its place and in its group", async () => {
    await startAsync();
    const id = TestBed.inject(TabSetService).create([todo], "Trip", TabSetColor.Red);
    bridge.areTabsTaken = false;
    await moveAsync(todo, "w2");
    const single = [documents(), layout.tabSets().sets.map(t => [t.id, t.name, t.color, t.keys])];
    await moveAsync(plan, "w2");

    expect(single).toEqual([[plan, todo, list], [[id, "Trip", TabSetColor.Red, [todo.key]]]]);
    expect([documents(), layout.tabSets().sets.map(t => t.keys), bridge.windowActions]).toEqual([[plan, todo, list], [[todo.key]], []]);
  });

  it("keeps a tab here when its module fails to let it go, and says so", async () => {
    await startAsync();
    const failure = new Error("The page has not been kept.");
    service.onLeaving("notes.note", () => Promise.reject(failure));
    await dropAsync([plan]);

    expect([errors, bridge.tabMoves, documents()]).toEqual([[failure], [], [plan, todo, list]]);
  });

  it.each([
    [WebViewSleepAnswer.TypedText, "Text you typed there is lost."],
    [WebViewSleepAnswer.DevicesInUse, "A call or a recording in it ends."],
    [WebViewSleepAnswer.Sending, "What it is sending now may not arrive."],
    [WebViewSleepAnswer.UnsavedPdf, "What you changed in the PDF is lost."],
    [WebViewSleepAnswer.Unclear, "The page doesn’t answer, so text you typed there may be lost."]
  ])("asks before a move that would lose something: %s", async (risk, loss) => {
    await startAsync();
    TestBed.inject(TabLabelService).setTitle(plan, "Garden plan");
    bridge.moveRisk = risk;
    await moveAsync(plan, "w2");
    const refused = [bridge.tabMoves.length, steps.length, documents().length];
    answers.push(true);
    await moveAsync(plan, "w2");

    expect(refused).toEqual([0, 0, 3]);
    expect([bridge.tabMoves.length, documents()]).toEqual([1, [todo, list]]);
    expect(questions.map(t => [t.title, t.text, t.confirmLabel])).toEqual(Array.from({ length: 2 }, () => ["Move the tab to another window?", `“Garden plan” loads again in the other window. ${loss}`, "Move"]));
  });

  it("opens a tab nobody took again in its group beside the others, and in the group in use when its own one is gone", async () => {
    await startAsync();
    const id = TestBed.inject(TabSetService).create([plan, todo], "Trip", TabSetColor.Red);
    bridge.areTabsTaken = false;
    await moveAsync(todo, "w2");
    const joined = [documents(), layout.tabSets().sets.map(t => [t.id, t.keys])];
    layout.place(list, new SplitDropTarget(layout.layout().documents.id, PanelEdge.Right));
    const groups = layout.layout().documentGroups.length;
    await moveAsync(list, "w2");

    expect(joined).toEqual([[plan, todo, list], [[id, [plan.key, todo.key]]]]);
    expect([groups, layout.layout().documentGroups.length, documents().toSorted((t, u) => t.key.localeCompare(u.key))]).toEqual([2, 1, [list, plan, todo]]);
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
    service.over(point);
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
    bridge.moveRisk = WebViewSleepAnswer.TypedText;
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
    bridge.moveRisk = WebViewSleepAnswer.TypedText;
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
    bridge.dragTabsOver({ x: 30, y: 10 });
    bridge.dragTabsOver(null);
    const points = shown.mock.calls.map(t => t[1]);
    bridge.bringTabs(arrival([todo, list], { point: { x: 30, y: 10 }, set: { name: "Trip", color: TabSetColor.Red } }));

    expect(points).toEqual([new WindowPoint(30, 10), null]);
    expect([documents(), layout.layout().documents.active]).toEqual([[todo, list, plan], todo]);
    expect(layout.tabSets().sets.map(t => [t.name, t.color, t.keys])).toEqual([["Trip", TabSetColor.Red, [todo.key, list.key]]]);
    expect([TestBed.inject(TabLabelService).titleOf(list), bridge.tabAnswers]).toEqual(["Title of list", [["7", true]]]);
  });

  it("opens a tab sent from the menu after the others, and refuses one it can't show", async () => {
    await startAsync([plan]);
    bridge.bringTabs(arrival([todo]));
    const looks = TestBed.inject(TabLabelService).lookOf(todo);
    bridge.bringTabs(arrival([new DocumentTab("clock.alarm", "1")]));
    bridge.bringTabs(arrival([]));
    bridge.bringTabs({ id: "8", tabs: [{ name: "notes.note" }] });

    bridge.bringTabs(arrival([list], { set: { name: "Trip", color: "Plaid" } }));

    expect([documents(), looks]).toEqual([[plan, todo, list], DocumentLook.none]);
    expect(layout.tabSets().sets.map(t => [t.name, Object.values(TabSetColor).includes(t.color)])).toEqual([["Trip", true]]);
    expect(bridge.tabAnswers).toEqual([["7", true], ["7", false], ["7", false], ["8", false], ["7", true]]);
    expect(errors).toHaveLength(1);
  });
});
