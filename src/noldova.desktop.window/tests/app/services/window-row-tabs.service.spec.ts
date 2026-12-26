/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, type Signal, type TemplateRef, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { BuildTokens } from "../../../src/app/models/build-tokens";
import { PanelEdge } from "../../../src/app/enums/panel-edge";
import { Bounds } from "../../../src/app/models/layout/bounds";
import { Layout } from "../../../src/app/models/layout/layout";
import { WindowRowTabsService } from "../../../src/app/services/window-row-tabs.service";
import { LayoutFixture } from "../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../fixtures/layout-service.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

@Component({
  template: `<ng-template #first>first</ng-template><ng-template #second>second</ng-template>`
})
class TemplatesComponent {
  public readonly first: Signal<TemplateRef<unknown>> = viewChild.required<TemplateRef<unknown>>("first");
  public readonly second: Signal<TemplateRef<unknown>> = viewChild.required<TemplateRef<unknown>>("second");
}

describe("WindowRowTabsService", () => {
  const registry = LayoutFixture.createRegistry();

  beforeEach(() => {
    PreloadBridgeFixture.install();
  });

  afterEach(() => {
    PreloadBridgeFixture.remove();
  });

  function templates(): TemplatesComponent {
    const fixture = TestBed.createComponent(TemplatesComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it("names no group and keeps no bar when the app leaves the document tabs out", async () => {
    const layout = await LayoutServiceFixture.prepareAsync(registry, Layout.createDefault(registry).openDocument(LayoutFixture.plan));
    const service = TestBed.inject(WindowRowTabsService);

    expect([service.isEnabled, service.groupId(), service.segments(), service.holds(layout.layout().documents.id)]).toEqual([false, null, [], false]);
    expect([service.firstEnd(), service.lastStart()]).toEqual([null, null]);
  });

  it("names the first document group in reading order when the app asks for the document tabs", async () => {
    TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs: true } }] });
    const layout = await LayoutServiceFixture.prepareAsync(registry, Layout.createDefault(registry).openDocument(LayoutFixture.plan));
    const service = TestBed.inject(WindowRowTabsService);

    expect([service.isEnabled, service.groupId()]).toEqual([true, layout.layout().documentGroups[0]?.id]);
  });

  it("draws the panel style with the Panel actions unless the app asks otherwise, and the browser style only with the document tabs", () => {
    const read = [{}, { documentTabs: true, tabStyle: "browser", panelActions: false }, { documentTabs: false, tabStyle: "browser" }].map(fields => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, ...fields } }] });
      const service = TestBed.inject(WindowRowTabsService);
      return [service.isBrowserStyle, service.hasPanelActions];
    });

    expect(read).toEqual([[false, true], [true, false], [false, true]]);
  });

  it("draws the panel style with the Panel actions for an app whose settings were written before both could be chosen", () => {
    TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.titleBar, useValue: { name: null, icon: null, documentTabs: true } }] });
    const service = TestBed.inject(WindowRowTabsService);

    expect([service.isEnabled, service.isBrowserStyle, service.hasPanelActions]).toEqual([true, false, true]);
  });

  it("gives each group at the top its place in the browser style, and the first group alone in the panel style", async () => {
    const opened = Layout.createDefault(registry).openDocument(LayoutFixture.plan).openDocument(LayoutFixture.todo).openDocument(LayoutFixture.settings);
    const beside = opened.splitGroup(LayoutFixture.todo, opened.documents.id, PanelEdge.Right);
    const initial = beside.splitGroup(LayoutFixture.settings, beside.documents.id, PanelEdge.Bottom);
    const read = async (tabStyle: string): Promise<readonly unknown[]> => {
      TestBed.resetTestingModule();
      PreloadBridgeFixture.install();
      TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs: true, tabStyle } }] });
      const layout = await LayoutServiceFixture.prepareAsync(registry, initial);
      const service = TestBed.inject(WindowRowTabsService);
      const [plan, todo, settings] = [LayoutFixture.plan, LayoutFixture.todo, LayoutFixture.settings].map(t => layout.layout().groupOf(t)?.id ?? -1);
      const [left, right] = [plan, todo].map(t => layout.geometry().frameOf(t ?? -1)?.bounds);
      const area = layout.geometry().area;
      const segments = service.segments().map(t => [
        t.groupId === plan ? "plan" : "todo", t.start === null ? null : t.start === right?.x, t.end === null ? null : t.end === left?.right
      ]);
      return [segments,
        [plan, todo, settings].map(t => service.holds(t ?? -1)), service.firstEnd() === left?.right, service.lastStart() === right?.x,
        service.edgesOf(area), service.edgesOf(new Bounds(area.x, 1, 1, 1))];
    };

    expect(await read("browser")).toEqual([
      [["plan", null, true], ["todo", true, null]], [true, true, false], true, true,
      [PanelEdge.Left, PanelEdge.Right, PanelEdge.Bottom], [PanelEdge.Left]
    ]);
    expect(await read("panel")).toEqual([[["plan", null, null]], [true, false, false], false, false, [], []]);
  });

  it("keeps the bar each group showed last and withdraws only that bar", async () => {
    await LayoutServiceFixture.prepareAsync(registry, Layout.createDefault(registry));
    const service = TestBed.inject(WindowRowTabsService);
    const { first, second } = templates();

    service.show(1, first());
    service.show(2, first());
    service.show(1, second());
    service.withdraw(1, first());
    const kept = [service.barOf(1), service.barOf(2), service.barOf(3)];
    service.withdraw(1, second());

    expect(kept).toEqual([second(), first(), null]);
    expect([service.barOf(1), service.barOf(2)]).toEqual([null, first()]);
  });
});
