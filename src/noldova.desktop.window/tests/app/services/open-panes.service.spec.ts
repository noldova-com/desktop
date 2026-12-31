/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { OverlayOutsideClickDispatcher, type OverlayRef, createOverlayRef } from "@angular/cdk/overlay";
import { ComponentPortal } from "@angular/cdk/portal";
import { Component, Injector } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import "@noldova/context.core";

import { OpenPanesService } from "../../../src/app/services/open-panes.service";

@Component({ template: "Pane" })
class PaneComponent {
}

describe("OpenPanesService", () => {
  let service: OpenPanesService;
  let overlays: OverlayRef[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: OverlayOutsideClickDispatcher, useExisting: OpenPanesService }] });
    service = TestBed.inject(OpenPanesService);
    overlays = [];
  });

  afterEach(() => overlays.forEach(t => t.dispose()));

  function open(panelClass?: string | string[], hasBackdrop: boolean = false): OverlayRef {
    const overlay = createOverlayRef(TestBed.inject(Injector), { hasBackdrop, ...Object.isUndefined(panelClass) ? {} : { panelClass } });
    overlays.push(overlay);
    overlay.attach(new ComponentPortal(PaneComponent));
    return overlay;
  }

  it("says a pane is open from the first one's opening until the last one has closed, however it closes", () => {
    const before = service.isOpen();
    const menu = open("nol-menu-pane");
    const submenu = open(["nol-menu-pane", "nol-submenu-pane"]);
    const both = service.isOpen();
    submenu.detach();
    const one = service.isOpen();
    menu.dispose();

    expect([before, both, one, service.isOpen()]).toEqual([false, true, true, false]);
  });

  it("counts a pane with no class of its own, and one that opens a second time", () => {
    const pane = open();
    const first = service.isOpen();
    pane.detach();
    const closed = service.isOpen();
    pane.attach(new ComponentPortal(PaneComponent));

    expect([first, closed, service.isOpen()]).toEqual([true, false, true]);
  });

  for (const standing of ["nol-tooltip-pane", "nol-link-reference-card-pane", "nol-window-cover-pane"])
    it(`leaves out a ${standing}, which no press outside closes`, () => {
      open(standing);

      expect(service.isOpen()).toBe(false);
    });

  it("leaves out a dialog, and counts a list open in it", () => {
    open("nol-dialog-pane", true);
    const dialog = service.isOpen();
    open("nol-dropdown-pane");

    expect([dialog, service.isOpen()]).toEqual([false, true]);
  });

  it("tells who listens of the page a press was in, until they stop", () => {
    const pages: Element[] = [];
    const stop = service.onPagePress(t => pages.push(t));
    service.noteOutsidePress(document.body);
    stop();
    service.noteOutsidePress(document.documentElement);

    expect(pages).toEqual([document.body]);
  });

  it("tells each open pane of a press the window can't see, the last opened first, and none that has closed or that no press outside closes", () => {
    const pressed: string[] = [];
    const listen = (name: string, pane: OverlayRef): OverlayRef => {
      pane.outsidePointerEvents().subscribe(t => pressed.push(`${name} ${String(t.target)}`));
      return pane;
    };
    listen("box", open("nol-popover-pane"));
    listen("list", open("nol-dropdown-pane"));
    listen("closed", open("nol-menu-pane")).detach();
    listen("tooltip", open("nol-tooltip-pane"));

    service.noteOutsidePress(document.body);

    expect(pressed).toEqual(["list null", "box null"]);
  });

  it("still tells a pane of a press outside it", () => {
    const pane = open("nol-menu-pane");
    const pressed: string[] = [];
    pane.outsidePointerEvents().subscribe(t => pressed.push(t.type));
    document.body.click();

    expect(pressed).toEqual(["click"]);
  });
});
