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

import { TabSetColor } from "../../../src/app/enums/tab-set-color";
import { PanelEdge } from "../../../src/app/enums/panel-edge";
import type { IKeptTabGroup } from "../../../src/app/interfaces/i-kept-tab-group";
import { BuildTokens } from "../../../src/app/models/build-tokens";
import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { Layout } from "../../../src/app/models/layout/layout";
import { ViewRegistry } from "../../../src/app/models/layout/view-registry";
import { SplitDropTarget } from "../../../src/app/models/layout/split-drop-target";
import type { Tab } from "../../../src/app/models/layout/tab";
import type { TabSet } from "../../../src/app/models/layout/tab-set";
import { ShellViews } from "../../../src/app/models/shell-views";
import { CloseCheckService } from "../../../src/app/services/close-check.service";
import { CommandService } from "../../../src/app/services/command.service";
import type { LayoutService } from "../../../src/app/services/layout.service";
import { MenuService } from "../../../src/app/services/menu.service";
import { ShellCommandsService } from "../../../src/app/services/shell-commands.service";
import { TabSetMenuService } from "../../../src/app/services/tab-set-menu.service";
import { TabSetService } from "../../../src/app/services/tab-set.service";
import { LayoutFixture } from "../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../fixtures/layout-service.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("TabSetService", () => {
  const { plan, todo, settings, files } = LayoutFixture;
  const list = note("list");
  const registry = LayoutFixture.createRegistry();
  let layout: LayoutService;
  let service: TabSetService;

  afterEach(() => PreloadBridgeFixture.remove());

  function note(name: string): DocumentTab {
    return new DocumentTab("notes.note", name);
  }

  async function startAsync(tabStyle: "browser" | "panel" = "browser"): Promise<void> {
    PreloadBridgeFixture.install();
    TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs: true, tabStyle } }] });
    const opened = [plan, todo, list, settings].reduce((current, t) => current.openDocument(t), Layout.createDefault(registry));
    layout = await LayoutServiceFixture.prepareAsync(registry, opened);
    service = TestBed.inject(TabSetService);
    TestBed.inject(TabSetMenuService);
    TestBed.inject(CommandService).setCommands(TestBed.inject(ShellCommandsService).commands);
  }

  function only(): TabSet {
    const set = service.sets().sets.at(0);
    if (Object.isUndefined(set))
      throw new Error("There is no group.");
    return set;
  }

  async function runAsync(name: string, commandArguments: JsonObject): Promise<void> {
    await service.commands.find(t => t.name === name)?.runAsync(commandArguments);
  }

  function showNotes(isActive: boolean): void {
    layout.setRegistry(new ViewRegistry(registry.views, isActive ? ["notes.note", "desktop.settings"] : ["desktop.settings"]));
  }

  function tabMenu(tab: Tab): readonly string[] {
    return TestBed.inject(MenuService).resolve("desktop.tab", { tab: tab.key }).flatMap(t => t.rows).map(t => t.title);
  }

  function groupMenu(tab: Tab): readonly string[] {
    return TestBed.inject(MenuService).resolve("desktop.tabSetChoices", { tab: tab.key }).flatMap(t => t.rows).map(t => t.title);
  }

  it("makes a group from a tab's menu and asks for its name, then lists it for the other tabs, which join it there and leave it again", async () => {
    await startAsync();
    const before = groupMenu(plan);
    await runAsync("desktop.addTabToGroup", { tab: plan.key });
    const asked = service.named() === only().id;
    service.rename(only(), "Trip");
    const offered = [groupMenu(plan), groupMenu(list), tabMenu(plan).includes("Remove from group"), tabMenu(list).includes("Remove from group")];
    await runAsync("desktop.addTabToGroup", { tab: list.key, tabSet: only().id });
    const joined = [only().keys, layout.layout().documents.tabs];
    await runAsync("desktop.removeTabFromGroup", { tab: plan.key });

    expect([before, asked]).toEqual([["New group"], true]);
    expect(offered).toEqual([["New group"], ["New group", "Trip"], true, false]);
    expect(joined).toEqual([[plan.key, list.key], [plan, list, todo, settings]]);
    expect([only().keys, layout.layout().documents.tabs]).toEqual([[list.key], [list, plan, todo, settings]]);
  });

  it("offers groups to document tabs of an app with browser-style tabs only, and the selected tab where none is named", async () => {
    await startAsync();
    const found = [service.tabOf(null), service.tabOf({ tab: plan.key }), service.tabOf({ tab: files.key }), service.tabOf({ tab: note("closed").key })];
    await runAsync("desktop.addTabToGroup", { tab: files.key });
    await runAsync("desktop.removeTabFromGroup", { tab: files.key });
    const [groups, choices] = [service.sets().sets, groupMenu(files)];
    TestBed.resetTestingModule();
    await startAsync("panel");

    expect(found).toEqual([settings, plan, null, null]);
    expect([groups, choices]).toEqual([[], []]);
    expect([service.tabOf({ tab: plan.key }), groupMenu(plan), tabMenu(plan).filter(t => t.includes("group") && !t.includes("next") && !t.includes("previous"))]).toEqual([null, [], []]);
  });

  it("offers a view that stands among the documents the same as a document's tab, and a view in a dock nothing", async () => {
    await startAsync();
    const { tabsTab } = ShellViews;
    layout.moveTab(files, layout.layout().documents.id, 1, true);
    const found = [service.tabOf({ tab: files.key }), service.tabOf({ tab: LayoutFixture.changes.key })];
    await runAsync("desktop.addTabToGroup", { tab: files.key });
    const [grouped, isOffered] = [only().keys, tabMenu(files).includes("Remove from group")];
    const resolve = vi.spyOn(TestBed.inject(MenuService), "resolve");
    TestBed.inject(TabSetMenuService).rowsOf(only());
    const context = resolve.mock.calls.at(-1)?.[1];
    service.onClosing("files.tree", () => undefined);
    const kept = service.countKept(only());
    await runAsync("desktop.removeTabFromGroup", { tab: files.key });

    expect([found, grouped, isOffered, service.sets().sets]).toEqual([[files, null], [files.key], true, []]);
    expect([context, kept]).toEqual([{ tab: files.key, view: "files.tree" }, 0]);
    expect(layout.layout().takes(tabsTab, layout.layout().documents)).toBe(false);
  });

  it.each([true, false])("closes only the tabs a group shows while a module is off, and keeps that module's tab in the group for when it is back: %s", async isKept => {
    await startAsync();
    const heard: IKeptTabGroup[] = [];
    service.onClosing("desktop.settings", t => heard.push(t));
    const app = new DocumentTab("desktop.settings", "app");
    layout.openDocument(app);
    service.create([plan, app, todo], "Trip");
    showNotes(false);
    const resolve = vi.spyOn(TestBed.inject(MenuService), "resolve");
    TestBed.inject(TabSetMenuService).rowsOf(only());
    const [shown, count, context] = [only().keys, service.countKept(only()), resolve.mock.calls.at(-1)?.[1]];
    service.rename(only(), "Home");
    service.toggle(only());
    service.recolor(only(), TabSetColor.Red);
    service.close(only(), isKept);
    const closed = [service.sets().sets, layout.layout().isOpen(app)];
    await layout.saveAsync();
    await layout.loadAsync();
    showNotes(true);

    expect([shown, count, context]).toEqual([[app.key], 1, { tab: app.key, document: "desktop.settings", instance: "app" }]);
    expect(closed).toEqual([[], false]);
    expect(heard).toEqual(isKept ? [{ name: "Home", color: "Red", instances: ["app"] }] : []);
    expect([only().name, only().isFolded, only().color, only().keys]).toEqual(["Home", true, TabSetColor.Red, [plan.key, todo.key]]);
    expect(layout.layout().documents.tabs).toEqual([plan, todo, list, settings]);
  });

  it("folds, colors and ungroups a group, leaving its tabs open", async () => {
    await startAsync();
    service.create([plan, todo], "Trip");
    service.toggle(only());
    service.recolor(only(), TabSetColor.Red);
    const changed = [only().isFolded, only().color, service.itemsOf(layout.layout().documents).map(t => t.key)];
    service.ungroup(only());

    expect(changed).toEqual([true, TabSetColor.Red, [expect.any(String), list.key, settings.key]]);
    expect([service.sets().sets, layout.layout().documents.tabs]).toEqual([[], [plan, todo, list, settings]]);
  });

  it("gives a closing group to the listeners of its documents when it is kept, and to none when it is deleted", async () => {
    await startAsync();
    const heard: (readonly [string, IKeptTabGroup, boolean])[] = [];
    const hear = (name: string) => (group: IKeptTabGroup): void => {
      heard.push([name, group, layout.layout().isOpen(plan)]);
    };
    const stop = service.onClosing("notes.note", hear("notes"));
    service.onClosing("notes.sheet", hear("sheets"));
    service.create([plan, todo, settings], "Trip", TabSetColor.Purple);
    const during = service.countKept(only());
    service.close(only(), true);
    const kept = [layout.layout().documents.tabs, service.sets().sets];
    service.create([list], "Home");
    const before = service.countKept(only());
    stop();
    const after = service.countKept(only());
    service.close(only(), false);

    expect([during, before, after]).toEqual([2, 1, 0]);
    expect(heard).toEqual([["notes", { name: "Trip", color: "Purple", instances: ["plan", "todo"] }, true]]);
    expect([kept, layout.layout().documents.tabs]).toEqual([[[list], []], []]);
  });

  it("counts what a module keeps by the documents in the group: none, some or all of them", async () => {
    await startAsync();
    service.create([settings], "App");
    const app = new DocumentTab("desktop.settings", "app");
    layout.openDocument(app);
    service.create([plan, app], "Mixed");
    service.create([todo, list], "Notes");
    const count = (): readonly number[] => service.sets().sets.map(t => service.countKept(t));
    const none = count();
    service.onClosing("notes.sheet", () => undefined);
    const unrelated = count();
    service.onClosing("notes.note", () => undefined);

    expect([none, unrelated, count()]).toEqual([[0, 0, 0], [0, 0, 0], [0, 1, 2]]);
  });

  it("tells one listener of two documents of each, until each is withdrawn", async () => {
    await startAsync();
    const heard: (readonly string[])[] = [];
    const hear = (group: IKeptTabGroup): void => {
      heard.push(group.instances);
    };
    const stops = [service.onClosing("notes.note", hear), service.onClosing("desktop.settings", hear)];
    const app = (name: string): DocumentTab => new DocumentTab("desktop.settings", name);
    for (const [index, tab] of [plan, todo, list].entries()) {
      layout.openDocument(app(`app ${index}`));
      service.create([tab, app(`app ${index}`)], "Trip");
      service.close(only(), true);
      stops[index]?.();
    }

    expect(heard).toEqual([["plan"], ["app 0"], ["app 1"]]);
  });

  it("tells of a group closed twice while a tab is asked once, without a tab closed meanwhile", async () => {
    await startAsync();
    const heard: IKeptTabGroup[] = [];
    service.onClosing("notes.note", t => heard.push(t));
    let answer: (canClose: boolean) => void = () => undefined;
    TestBed.inject(CloseCheckService).register("notes.note", t => t === "list" ? new Promise<boolean>(resolve => answer = resolve) : Promise.resolve(true));
    service.create([plan, todo, list], "Trip");
    const set = only();
    service.close(set, true);
    service.close(set, true);
    await vi.waitFor(() => {
      layout.close(plan);
      answer(true);
      expect(layout.layout().documents.tabs).toEqual([settings]);
    });

    expect(heard).toEqual([{ name: "Trip", color: "Green", instances: ["todo", "list"] }]);
  });

  it("reports a listener that fails, still tells the others and closes the group", async () => {
    const [errors, heard]: [unknown[], string[]] = [[], []];
    const failure = new Error("The group could not be kept.");
    TestBed.configureTestingModule({ providers: [{ provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } }] });
    await startAsync();
    service.onClosing("notes.note", () => {
      throw failure;
    });
    service.onClosing("notes.note", t => heard.push(t.name));
    service.create([plan, todo], "Trip");
    service.close(only(), true);

    expect([errors, heard, layout.layout().documents.tabs]).toEqual([[failure], ["Trip"], [list, settings]]);
  });

  it("keeps the group open and tells no one while one of its tabs refuses to close", async () => {
    await startAsync();
    const heard: IKeptTabGroup[] = [];
    service.onClosing("notes.note", t => heard.push(t));
    TestBed.inject(CloseCheckService).register("notes.note", t => Promise.resolve(t !== "todo"));
    service.create([plan, todo], "Trip");
    service.close(only(), true);
    await vi.waitFor(() => Promise.resolve());

    expect([heard, only().keys, layout.layout().documents.tabs]).toEqual([[], [plan.key, todo.key], [plan, todo, list, settings]]);
  });

  it("opens a kept group from its open tabs, with its name and color, a new color for one it doesn't know, and nothing without open tabs", async () => {
    await startAsync();
    service.open("notes.note", { name: "Trip", color: "Orange", instances: ["list", "gone", "plan"] });
    service.open("notes.note", { name: "Home", color: "Teal", instances: ["todo"] });
    service.open("notes.note", { name: "Empty", color: "Red", instances: ["gone"] });

    expect(service.sets().sets.map(t => [t.name, t.color, t.keys])).toEqual([["Trip", TabSetColor.Orange, [plan.key, list.key]], ["Home", TabSetColor.Green, [todo.key]]]);
  });

  for (const canClose of [true, false])
    it(`goes by the answer to a close that a tab of another pane waits for as a module's group brings it over, and asks once: ${canClose ? "closes it" : "keeps it"}`, async () => {
      await startAsync();
      layout.place(list, new SplitDropTarget(layout.layout().documents.id, PanelEdge.Right));
      const pane = layout.layout().groupOf(plan)?.id;
      const asked: string[] = [];
      const settled: string[] = [];
      let answer: (canClose: boolean) => void = () => undefined;
      const checks = TestBed.inject(CloseCheckService);
      checks.register("notes.note", t => {
        asked.push(t);
        return new Promise(resolve => answer = resolve);
      });
      checks.close([list], () => settled.push("first"));
      service.open("notes.note", { name: "Trip", color: "Red", instances: ["plan", "list"] });
      const gathered = layout.layout().groupOf(list)?.id;
      checks.close([note("list")], () => settled.push("second"));
      const waiting = [...asked];
      answer(canClose);
      await vi.waitFor(() => expect(settled).toHaveLength(2));

      expect([gathered === pane, waiting, asked]).toEqual([true, ["list"], ["list"]]);
      expect([layout.layout().isOpen(list), only().keys]).toEqual([!canClose, canClose ? [plan.key] : [plan.key, list.key]]);
    });

  it("lists the rows modules add to a group's menu for its last tab, and none for a group that is gone", async () => {
    await startAsync();
    const menus = TestBed.inject(TabSetMenuService);
    const resolve = vi.spyOn(TestBed.inject(MenuService), "resolve");
    service.create([plan, todo], "Trip");
    const set = only();
    menus.rowsOf(set);
    service.create([settings], "App");
    const app = service.sets().sets[1] ?? set;
    menus.rowsOf(app);
    const contexts = resolve.mock.calls.map(t => t.slice(0, 2));
    service.ungroup(set);

    expect(contexts).toEqual([
      ["desktop.tabSet", { tab: todo.key, document: "notes.note", instance: "todo" }],
      ["desktop.tabSet", { tab: settings.key, document: "desktop.settings" }]
    ]);
    expect(menus.rowsOf(set)).toEqual([]);
  });
});
