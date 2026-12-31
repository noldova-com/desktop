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
import { EmptyDockFixture } from "../../fixtures/empty-dock.fixture";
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
  let dock: EmptyDockFixture;

  beforeEach(async () => {
    PreloadBridgeFixture.install();
    layout = await LayoutServiceFixture.prepareAsync(registry, Layout.createDefault(registry));
    dock = new EmptyDockFixture(layout);
    TestBed.inject(CommandService).setCommands(TestBed.inject(ShellCommandsService).commands);
  });

  afterEach(() => PreloadBridgeFixture.remove());

  for (const side of Object.values(DockSide)) {
    it(`opens the view closed last at the ${side} in one press, in front and as an ordinary view, and hides it with the next`, async () => {
      dock.closeAll(side, ["first", "last", "second"]);
      const empty = [dock.shownIn(side), dock.stateOf(side)];

      await dock.toggleAsync(side);
      const opened = [dock.shownIn(side), dock.stateOf(side), layout.layout().groupOf(EmptyDockFixture.viewOf(side, "second"))?.active?.name];
      await dock.toggleAsync(side);

      expect(empty).toEqual([[], [true, false]]);
      expect(opened).toEqual([[EmptyDockFixture.viewOf(side, "second").name], [true, true], EmptyDockFixture.viewOf(side, "second").name]);
      expect([dock.shownIn(side), dock.stateOf(side)]).toEqual([[EmptyDockFixture.viewOf(side, "second").name], [true, false]]);

      layout.close(EmptyDockFixture.viewOf(side, "second"));
      await dock.toggleAsync(side);
      expect([dock.shownIn(side), dock.stateOf(side)]).toEqual([[EmptyDockFixture.viewOf(side, "second").name], [true, true]]);
    });

    it(`opens the view closed before it at the ${side} once the last one's module is gone, failed or shows it elsewhere, then the app's first there`, async () => {
      dock.closeAll(side, ["first", "last", "second"]);
      const without = views.filter(t => t.name !== EmptyDockFixture.viewOf(side, "second").name);
      layout.setRegistry(new ViewRegistry(without, ["notes.note"]));
      await dock.toggleAsync(side);
      const gone = dock.shownIn(side);
      dock.closeAll(side, ["last"]);

      const absent = new Set([EmptyDockFixture.viewOf(side, "last").name]);
      layout.setRegistry(new ViewRegistry(views, ["notes.note"],
        undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, absent));
      layout.openView(EmptyDockFixture.viewOf(side, "second"), true, side === DockSide.Left ? DockSide.Right : DockSide.Left);
      await dock.toggleAsync(side);
      const failed = dock.shownIn(side);

      expect([gone, failed]).toEqual([[EmptyDockFixture.viewOf(side, "last").name], [EmptyDockFixture.viewOf(side, "first").name]]);
    });

    it(`opens the app's first view at the ${side} when none was ever closed there`, async () => {
      layout = await LayoutServiceFixture.prepareAsync(registry, Layout.createDefault(ViewRegistry.createEmpty()));

      await dock.toggleAsync(side);

      expect([dock.shownIn(side), dock.stateOf(side)]).toEqual([[EmptyDockFixture.viewOf(side, "first").name], [true, true]]);
    });

    it(`remembers the view closed last at the ${side} over a restart`, async () => {
      dock.closeAll(side, ["first", "second", "last"]);
      await layout.saveAsync();
      await layout.loadAsync();
      const empty = [dock.shownIn(side), dock.stateOf(side)];

      await dock.toggleAsync(side);

      expect([empty, dock.shownIn(side), dock.stateOf(side)]).toEqual([[[], [true, false]], [EmptyDockFixture.viewOf(side, "last").name], [true, true]]);
    });

    it(`opens it at the ${side} even in a window too small for the dock`, async () => {
      dock.closeAll(side, ["first", "last", "second"]);
      layout.setViewport(40, 21.25);

      await dock.toggleAsync(side);

      expect([dock.shownIn(side), dock.stateOf(side)]).toEqual([[EmptyDockFixture.viewOf(side, "second").name], [true, true]]);
    });

    it(`is not checked at the ${side} while the dock's only view is shown in a dialog, and is again after it`, () => {
      dock.closeAll(side, ["first", "second"]);
      const before = dock.stateOf(side);
      layout.hide(EmptyDockFixture.viewOf(side, "last"));
      const inDialog = dock.stateOf(side);
      layout.hide(null);

      expect([before, inDialog, dock.stateOf(side)]).toEqual([[true, true], [true, false], [true, true]]);
    });

    it(`does nothing at the ${side} and is disabled when the app has no view for that side, other than ones it opens with an instance`, async () => {
      const session = new ViewType("terminal.session", side, false, true);
      layout.setRegistry(new ViewRegistry([...views.filter(t => t.defaultSide !== side), session], ["notes.note"]));
      const before = layout.layout();

      await dock.toggleAsync(side);
      layout.toggleDock(side);

      expect([dock.shownIn(side), dock.stateOf(side), layout.layout() === before]).toEqual([[], [false, false], true]);
      layout.openView(new ViewTab("terminal.session", "1"));
      expect(dock.stateOf(side)).toEqual([true, true]);
      layout.close(new ViewTab("terminal.session", "1"));
      expect(dock.stateOf(side)).toEqual([false, false]);
    });
  }

  for (const side of Object.values(DockSide)) {
    it(`opens the view closed last at the ${side} over the documents while the dock has Auto-hide, on exactly while it is open, and keeps it through every change of the dock and a restart`, async () => {
      const name = EmptyDockFixture.viewOf(side, "second").name;
      layout.toggleAutoHide(side);
      dock.closeAll(side, ["first", "last", "second"]);
      const { closedViews } = layout.layout().dock(side);
      await layout.saveAsync();
      await layout.loadAsync();
      const empty = [layout.layout().dock(side).isAutoHide, layout.layout().dock(side).closedViews, dock.stateOf(side)];

      await dock.toggleAsync(side);
      const opened = [dock.shownIn(side), layout.geometry().isOver(side), dock.stateOf(side)];
      layout.hideDock(side);
      const shut = dock.stateOf(side);
      layout.toggleMaximized(side);
      layout.toggleMaximized(side);
      layout.resizeDock(side, 20);
      layout.toggleAutoHide(side);

      expect(closedViews[0]).toBe(name);
      expect(empty).toEqual([true, closedViews, [true, false]]);
      expect([opened, shut]).toEqual([[[name], true, [true, true]], [true, false]]);
      expect(layout.layout().dock(side).closedViews).toEqual(closedViews);
    });
  }

  it("counts no view that moved out of a dock as closed there, nor one closed among the documents", async () => {
    dock.closeAll(DockSide.Left, ["first", "second"]);
    layout.place(EmptyDockFixture.viewOf(DockSide.Left, "last"), new SideDropTarget(DockSide.Right));
    layout.moveTab(EmptyDockFixture.viewOf(DockSide.Bottom, "last"), layout.layout().documents.id, 0, true);
    layout.close(EmptyDockFixture.viewOf(DockSide.Bottom, "last"));

    await dock.toggleAsync(DockSide.Left);

    expect(dock.shownIn(DockSide.Left)).toEqual([EmptyDockFixture.viewOf(DockSide.Left, "second").name]);
    expect(layout.layout().dock(DockSide.Bottom).closedViews).toEqual([]);
  });

  it("forgets what was closed on Reset the layout", () => {
    layout.close(EmptyDockFixture.viewOf(DockSide.Left, "last"));
    const closed = layout.layout().dock(DockSide.Left).closedViews;

    layout.reset();

    expect([closed, layout.layout().dock(DockSide.Left).closedViews]).toEqual([[EmptyDockFixture.viewOf(DockSide.Left, "last").name], []]);
  });

  it("never brings back the panel that lists the tabs, which its setting shows", async () => {
    const tabs = new ViewType("desktop.tabs", DockSide.Left, false);
    layout = await LayoutServiceFixture.prepareAsync(new ViewRegistry([tabs], []), Layout.createDefault(ViewRegistry.createEmpty()));
    layout.openView(new ViewTab("desktop.tabs"));
    layout.close(new ViewTab("desktop.tabs"));

    expect([layout.layout().dock(DockSide.Left).closedViews, dock.stateOf(DockSide.Left)]).toEqual([[], [false, false]]);
  });
});
