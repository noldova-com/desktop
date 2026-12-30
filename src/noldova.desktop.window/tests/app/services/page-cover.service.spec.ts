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
    await vi.waitFor(() => expect(told).toEqual(["first", "second"]));

    leaveFirst();
    leaveFirst();
    document.body.dispatchEvent(new Event("transitionend", { bubbles: true }));
    await vi.waitFor(() => expect(told).toEqual(["first", "second", "second"]));
    window.dispatchEvent(new Event("resize"));
    leaveSecond();
    add("div", {}, "three");
    const cancelled = vi.spyOn(window, "requestAnimationFrame");
    window.dispatchEvent(new Event("resize"));

    expect(cancelled).not.toHaveBeenCalled();
    cancelled.mockRestore();
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    expect(told).toEqual(["first", "second", "second"]);
  });
});
