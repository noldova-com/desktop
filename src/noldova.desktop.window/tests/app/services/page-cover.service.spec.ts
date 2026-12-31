/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { TestBed } from "@angular/core/testing";

import { PageCoverService } from "../../../src/app/services/page-cover.service";

describe("PageCoverService", () => {
  let area: HTMLElement;
  let added: HTMLElement[];
  let cover: PageCoverService;

  beforeEach(() => {
    added = [];
    area = add("div", { left: "100px", top: "100px", width: "200px", height: "100px" });
    cover = TestBed.inject(PageCoverService);
  });

  afterEach(() => {
    for (const element of added)
      element.remove();
  });

  function add(name: string, box: Readonly<Record<string, string>>, className: string = String.empty, parent: HTMLElement = document.body): HTMLElement {
    const element = document.createElement(name);
    element.className = className;
    Object.assign(element.style, { position: "fixed", margin: "0", padding: "0", border: "0", ...box });
    parent.append(element);
    added.push(element);
    return element;
  }

  function frameAsync(): Promise<void> {
    return new Promise(resolve => requestAnimationFrame(() => resolve()));
  }

  function isCovered(): boolean {
    return cover.isCovered(area, area.getBoundingClientRect());
  }

  it("finds a place free while nothing lies over it, and what is drawn in it covers nothing", () => {
    const before = isCovered();
    add("div", { left: "110px", top: "110px", width: "50px", height: "50px" }, "cdk-overlay-pane", area);

    expect([before, isCovered()]).toEqual([false, false]);
  });

  it.each([
    ["a menu's pane over a corner", "cdk-overlay-pane", { left: "290px", top: "190px", width: "40px", height: "40px", "pointer-events": "none" }, true],
    ["a dialog's backdrop", "cdk-overlay-backdrop", { left: "0", top: "0", width: "600px", height: "500px", "pointer-events": "none" }, true],
    ["a notification", "nol-toast", { left: "150px", top: "120px", width: "20px", height: "20px" }, true],
    ["a panel over the middle", "panel", { left: "190px", top: "140px", width: "20px", height: "20px" }, true],
    ["a pane beside it", "cdk-overlay-pane", { left: "300px", top: "100px", width: "40px", height: "40px" }, false],
    ["a pane with no size", "cdk-overlay-pane", { left: "150px", top: "120px", width: "0", height: "0" }, false]
  ])("says whether %s covers it", (_, className, box, expected) => {
    add("div", box, className);

    expect(isCovered()).toBe(expected);
  });

  it("counts a dock over the documents from the start of its slide, where it will stand", () => {
    const around = add("div", { left: "20px", top: "10px", width: "600px", height: "500px", "pointer-events": "none" });
    const dock = add("span", { position: "absolute", left: "0", top: "0", width: "120px", height: "500px", transform: "translate(-120px, 0)" }, "nol-dock-over", around);
    const sliding = isCovered();
    dock.style.width = "60px";

    expect([sliding, isCovered()]).toEqual([true, false]);
  });

  it("counts nothing for the layer that waits for the pointer beside a dock that hid", () => {
    add("span", { left: "0", top: "0", width: "600px", height: "500px" }, "nol-dock-outside");

    expect(isCovered()).toBe(false);
  });

  it.each([
    ["at the left", { left: "0", top: "0", width: "150.5px", height: "500px" }, [151, 100, 149, 100]],
    ["at the right", { left: "249.5px", top: "0", width: "400px", height: "500px" }, [100, 100, 149, 100]],
    ["at the bottom", { left: "0", top: "159.5px", width: "600px", height: "200px" }, [100, 100, 200, 59]],
    ["over the middle", { left: "150px", top: "0", width: "20px", height: "500px" }, null],
    ["over all of it", { left: "0", top: "0", width: "600px", height: "500px" }, null],
    ["over a corner", { left: "0", top: "0", width: "150px", height: "150px" }, null],
    ["beside it", { left: "0", top: "0", width: "100px", height: "500px" }, null]
  ])("finds the part of a place that a dock %s leaves free", (_, box, expected) => {
    add("div", box, "nol-dock-over");
    const part = cover.findPart(area, area.getBoundingClientRect());

    expect(part === null ? null : [part.x, part.y, part.width, part.height]).toEqual(expected);
  });

  it("finds the free part beside the dock's grip, which takes the pointer beyond its own box", () => {
    add("div", { left: "0", top: "0", width: "146px", height: "500px" }, "nol-dock-over");
    const grip = add("div", { left: "146px", top: "0", width: "4px", height: "500px" }, "nol-dock-sash-slid");
    add("div", { position: "absolute", left: "-4px", top: "0", width: "14px", height: "500px" }, "", grip);
    const part = cover.findPart(area, area.getBoundingClientRect());

    expect(grip.contains(document.elementFromPoint(151, 150))).toBe(true);
    expect([part?.x, part?.width]).toEqual([150, 150]);
  });

  it("finds no free part while anything else lies over it too", () => {
    add("div", { left: "0", top: "0", width: "150px", height: "500px" }, "nol-dock-over");
    const before = cover.findPart(area, area.getBoundingClientRect());
    const menu = add("div", { left: "140px", top: "110px", width: "40px", height: "40px" }, "cdk-overlay-pane");
    const under = cover.findPart(area, area.getBoundingClientRect());
    menu.style.width = "10px";

    expect([before?.x, under, cover.findPart(area, area.getBoundingClientRect())?.x]).toEqual([150, null, 150]);
  });

  it("looks at the pane in an open popover, not at the popover that fills the window around it", () => {
    const popover = add("div", { left: "0", top: "0", width: "600px", height: "500px", background: "none", "pointer-events": "none" });
    popover.popover = "manual";
    const pane = add("div", { left: "400px", top: "300px", width: "40px", height: "40px" }, "cdk-overlay-pane", popover);
    popover.showPopover();
    const beside = isCovered();
    Object.assign(pane.style, { left: "150px", top: "120px" });

    expect([beside, isCovered()]).toEqual([false, true]);
  });

  it("knows an open dialog", () => {
    const before = cover.hasDialog();
    add("div", {}, "cdk-dialog-container");

    expect([before, cover.hasDialog()]).toEqual([false, true]);
  });

  it("tells each watcher of a change once in a frame, and nobody after the last one left", async () => {
    const told: string[] = [];
    const leaveFirst = cover.watch(() => told.push("first"));
    const leaveSecond = cover.watch(() => told.push("second"));
    add("div", {}, "one");
    add("div", {}, "two");
    window.dispatchEvent(new Event("resize"));
    await frameAsync();
    const both = [...told];

    leaveFirst();
    leaveFirst();
    document.body.dispatchEvent(new Event("transitionend", { bubbles: true }));
    await frameAsync();
    const last = [...told];
    window.dispatchEvent(new Event("resize"));
    leaveSecond();
    add("div", {}, "three");
    const cancelled = vi.spyOn(window, "requestAnimationFrame");
    window.dispatchEvent(new Event("resize"));

    expect(cancelled).not.toHaveBeenCalled();
    cancelled.mockRestore();
    await frameAsync();
    expect([both, last, told]).toEqual([["first", "second"], ["first", "second", "second"], ["first", "second", "second"]]);
  });
});
