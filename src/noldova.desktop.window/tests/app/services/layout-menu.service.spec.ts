/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import type { JsonObject, JsonValue } from "@noldova/context.json";

import { DockSide } from "../../../src/app/enums/dock-side";
import { BuildTokens } from "../../../src/app/models/build-tokens";
import { TabLabel } from "../../../src/app/models/layout/tab-label";
import { ViewRegistry } from "../../../src/app/models/layout/view-registry";
import { ViewType } from "../../../src/app/models/layout/view-type";
import type { MenuItem } from "../../../src/app/models/menu-item";
import { LayoutMenuService } from "../../../src/app/services/layout-menu.service";
import { LayoutService } from "../../../src/app/services/layout.service";
import { MenuService } from "../../../src/app/services/menu.service";
import { SettingsService } from "../../../src/app/services/settings.service";
import { TabLabelService } from "../../../src/app/services/tab-label.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("LayoutMenuService", () => {
  beforeEach(() => {
    PreloadBridgeFixture.install();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PreloadBridgeFixture.remove();
  });

  function provided(): ReadonlyMap<string, (context: JsonObject) => readonly MenuItem[]> {
    const provide = vi.spyOn(TestBed.inject(MenuService), "provideGroup");
    TestBed.inject(LayoutMenuService);
    return new Map(provide.mock.calls);
  }

  function itemsOf(groups: ReadonlyMap<string, (context: JsonObject) => readonly MenuItem[]>, group: string): readonly MenuItem[] {
    const provider = groups.get(group);
    if (Object.isUndefined(provider))
      throw new Error(`The layout menu provides no ${group}.`);
    return provider({});
  }

  function read(items: readonly MenuItem[]): readonly (readonly [string | null, JsonObject, string | null])[] {
    return items.map(t => [t.command, t.commandArguments, t.label]);
  }

  it("provides the views to the layout menu and to the View menu", () => {
    expect([...provided().keys()]).toEqual(expect.arrayContaining(["desktop.layoutViews", "desktop.panelList", "desktop.viewPanels"]));
  });

  for (const [setting, title] of [["Submenu", "a submenu"], ["List", "rows of its own"], [null, "a submenu while the settings haven't arrived"]] as const)
    it(`gives the View menu ${title}, and the submenu the layout menu's rows`, () => {
      const values = signal(new Map<string, JsonValue>(Object.isNull(setting) ? [] : [["desktop.viewPanels", setting]]));
      TestBed.configureTestingModule({ providers: [{ provide: SettingsService, useValue: { definitions: signal([]), values } }] });
      TestBed.inject(LayoutService).setRegistry(new ViewRegistry([new ViewType("files.tree", DockSide.Left, true), new ViewType("terminal.shell", DockSide.Bottom, false, true)], []));
      const groups = provided();
      const view = itemsOf(groups, "desktop.viewPanels");
      const rows = [["desktop.toggleView", { view: "files.tree" }, "files.tree"]];

      expect(view.map(t => t.submenu)).toEqual([setting === "List" ? null : "desktop.panels"]);
      expect(read(view)).toEqual(setting === "List" ? rows : [[null, {}, null]]);
      expect([read(itemsOf(groups, "desktop.panelList")), read(itemsOf(groups, "desktop.layoutViews"))]).toEqual([rows, rows]);
    });

  it("offers to show or hide each view without instances, under its label, or its name when it has none", () => {
    TestBed.inject(LayoutService).setRegistry(new ViewRegistry([
      new ViewType("files.tree", DockSide.Left, true),
      new ViewType("git.changes", DockSide.Right, false),
      new ViewType("terminal.shell", DockSide.Bottom, false, true)
    ], ["notes.note"]));
    TestBed.inject(TabLabelService).register("files.tree", new TabLabel("Files", "folder"));
    const groups = provided();

    expect(read(itemsOf(groups, "desktop.layoutViews"))).toEqual([
      ["desktop.toggleView", { view: "files.tree" }, "Files"],
      ["desktop.toggleView", { view: "git.changes" }, "git.changes"]
    ]);
  });

  it("follows the views the layout has when the menu is read", () => {
    const groups = provided();
    const before = read(itemsOf(groups, "desktop.layoutViews"));

    TestBed.inject(LayoutService).setRegistry(new ViewRegistry([new ViewType("files.search", DockSide.Left, false)], []));

    expect([before, read(itemsOf(groups, "desktop.layoutViews"))]).toEqual([[], [["desktop.toggleView", { view: "files.search" }, "files.search"]]]);
  });

  for (const [choice, names] of [["Top", ["files.tree"]], ["Panel", ["desktop.tabs", "files.tree"]]] as const)
    it(`offers ${choice === "Top" ? "no tabs panel while the tabs are on top" : "the tabs panel while the tabs are in it"}`, () => {
      TestBed.configureTestingModule({
        providers: [
          { provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs: true, tabStyle: "browser" } },
          { provide: SettingsService, useValue: { definitions: signal([]), values: signal(new Map<string, JsonValue>([["desktop.tabsSide", choice]])) } }
        ]
      });
      TestBed.inject(LayoutService).setRegistry(new ViewRegistry([new ViewType("desktop.tabs", DockSide.Left, false), new ViewType("files.tree", DockSide.Left, true)], []));

      expect(itemsOf(provided(), "desktop.layoutViews").map(t => t.commandArguments["view"])).toEqual(names);
    });
});
