/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { TestBed } from "@angular/core/testing";

import { DockSide } from "../../../src/app/enums/dock-side";
import { Layout } from "../../../src/app/models/layout/layout";
import { SideDropTarget } from "../../../src/app/models/layout/side-drop-target";
import { ViewRegistry } from "../../../src/app/models/layout/view-registry";
import { ViewTab } from "../../../src/app/models/layout/view-tab";
import { ViewType } from "../../../src/app/models/layout/view-type";
import { CommandService } from "../../../src/app/services/command.service";
import type { LayoutService } from "../../../src/app/services/layout.service";
import { ShellCommandsService } from "../../../src/app/services/shell-commands.service";
import { LayoutServiceFixture } from "../../fixtures/layout-service.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("Showing an empty dock", () => {
  const views = Object.values(DockSide).flatMap(side => [
    new ViewType(`${side.toLowerCase()}.last`, side, true, false, null, false, 1),
    new ViewType(`${side.toLowerCase()}.second`, side, true, false, null, false, 0, 20),
    new ViewType(`${side.toLowerCase()}.first`, side, true, false, null, false, 0, 10)
  ]);
  const registry = new ViewRegistry(views, ["notes.note"]);
  let layout: LayoutService;

  beforeEach(async () => {
    PreloadBridgeFixture.install();
    layout = await LayoutServiceFixture.prepareAsync(registry, Layout.createDefault(registry));
    TestBed.inject(CommandService).setCommands(TestBed.inject(ShellCommandsService).commands);
  });

  afterEach(() => PreloadBridgeFixture.remove());

  function viewOf(side: DockSide, name: string): ViewTab {
    return new ViewTab(`${side.toLowerCase()}.${name}`);
  }

  function shownIn(side: DockSide): readonly string[] {
    return layout.available().dock(side).root?.groups.flatMap(t => t.tabs.map(u => u.name)) ?? [];
  }

  function closeAll(side: DockSide, names: readonly string[]): void {
    for (const name of names)
      layout.close(viewOf(side, name));
  }

  function stateOf(side: DockSide): readonly boolean[] {
    const commands = TestBed.inject(CommandService);
    const command = `desktop.toggle${side}Dock`;
    return [commands.isAvailable(command, null), commands.isChecked(command)];
  }

  async function toggleAsync(side: DockSide): Promise<void> {
    await TestBed.inject(CommandService).runAsync(`desktop.toggle${side}Dock`, null);
    TestBed.tick();
  }

  for (const side of Object.values(DockSide)) {
    it(`opens the view closed last at the ${side} in one press, in front and as an ordinary view, and hides it with the next`, async () => {
      closeAll(side, ["first", "last", "second"]);
      const empty = [shownIn(side), stateOf(side)];

      await toggleAsync(side);
      const opened = [shownIn(side), stateOf(side), layout.layout().groupOf(viewOf(side, "second"))?.active?.name];
      await toggleAsync(side);

      expect(empty).toEqual([[], [true, false]]);
      expect(opened).toEqual([[viewOf(side, "second").name], [true, true], viewOf(side, "second").name]);
      expect([shownIn(side), stateOf(side)]).toEqual([[viewOf(side, "second").name], [true, false]]);

      layout.close(viewOf(side, "second"));
      await toggleAsync(side);
      expect([shownIn(side), stateOf(side)]).toEqual([[viewOf(side, "second").name], [true, true]]);
    });

    it(`opens the view closed before it at the ${side} once the last one's module is gone, failed or shows it elsewhere, then the app's first there`, async () => {
      closeAll(side, ["first", "last", "second"]);
      const without = views.filter(t => t.name !== viewOf(side, "second").name);
      layout.setRegistry(new ViewRegistry(without, ["notes.note"]));
      await toggleAsync(side);
      const gone = shownIn(side);
      closeAll(side, ["last"]);

      const absent = new Set([viewOf(side, "last").name]);
      layout.setRegistry(new ViewRegistry(views, ["notes.note"],
        undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, absent));
      layout.openView(viewOf(side, "second"), true, side === DockSide.Left ? DockSide.Right : DockSide.Left);
      await toggleAsync(side);
      const failed = shownIn(side);

      expect([gone, failed]).toEqual([[viewOf(side, "last").name], [viewOf(side, "first").name]]);
    });

    it(`opens the app's first view at the ${side} when none was ever closed there`, async () => {
      layout = await LayoutServiceFixture.prepareAsync(registry, Layout.createDefault(ViewRegistry.createEmpty()));

      await toggleAsync(side);

      expect([shownIn(side), stateOf(side)]).toEqual([[viewOf(side, "first").name], [true, true]]);
    });

    it(`remembers the view closed last at the ${side} over a restart`, async () => {
      closeAll(side, ["first", "second", "last"]);
      await layout.saveAsync();
      await layout.loadAsync();
      const empty = [shownIn(side), stateOf(side)];

      await toggleAsync(side);

      expect([empty, shownIn(side), stateOf(side)]).toEqual([[[], [true, false]], [viewOf(side, "last").name], [true, true]]);
    });

    it(`opens it at the ${side} even in a window too small for the dock`, async () => {
      closeAll(side, ["first", "last", "second"]);
      layout.setViewport(40, 21.25);

      await toggleAsync(side);

      expect([shownIn(side), stateOf(side)]).toEqual([[viewOf(side, "second").name], [true, true]]);
    });

    it(`does nothing at the ${side} and is disabled when the app has no view for that side, other than ones it opens with an instance`, async () => {
      const session = new ViewType("terminal.session", side, false, true);
      layout.setRegistry(new ViewRegistry([...views.filter(t => t.defaultSide !== side), session], ["notes.note"]));
      const before = layout.layout();

      await toggleAsync(side);
      layout.toggleDock(side);

      expect([shownIn(side), stateOf(side), layout.layout() === before]).toEqual([[], [false, false], true]);
      layout.openView(new ViewTab("terminal.session", "1"));
      expect(stateOf(side)).toEqual([true, true]);
      layout.close(new ViewTab("terminal.session", "1"));
      expect(stateOf(side)).toEqual([false, false]);
    });
  }

  it("counts no view that moved out of a dock as closed there, nor one closed among the documents", async () => {
    closeAll(DockSide.Left, ["first", "second"]);
    layout.place(viewOf(DockSide.Left, "last"), new SideDropTarget(DockSide.Right));
    layout.moveTab(viewOf(DockSide.Bottom, "last"), layout.layout().documents.id, 0, true);
    layout.close(viewOf(DockSide.Bottom, "last"));

    await toggleAsync(DockSide.Left);

    expect(shownIn(DockSide.Left)).toEqual([viewOf(DockSide.Left, "second").name]);
    expect(layout.layout().dock(DockSide.Bottom).closedViews).toEqual([]);
  });

  it("forgets what was closed on Reset the layout", () => {
    layout.close(viewOf(DockSide.Left, "last"));
    const closed = layout.layout().dock(DockSide.Left).closedViews;

    layout.reset();

    expect([closed, layout.layout().dock(DockSide.Left).closedViews]).toEqual([[viewOf(DockSide.Left, "last").name], []]);
  });

  it("never brings back the panel that lists the tabs, which its setting shows", async () => {
    const tabs = new ViewType("desktop.tabs", DockSide.Left, false);
    layout = await LayoutServiceFixture.prepareAsync(new ViewRegistry([tabs], []), Layout.createDefault(ViewRegistry.createEmpty()));
    layout.openView(new ViewTab("desktop.tabs"));
    layout.close(new ViewTab("desktop.tabs"));

    expect([layout.layout().dock(DockSide.Left).closedViews, stateOf(DockSide.Left)]).toEqual([[], [false, false]]);
  });
});
