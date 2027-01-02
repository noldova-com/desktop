/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { RegionFocusService } from "../../../src/app/services/region-focus.service";
import { DomFixture } from "../../fixtures/dom.fixture";
import { MemoryFixture } from "../../fixtures/memory.fixture";

class RegionWalkFixture {
  private readonly regions: RegionFocusService;

  public constructor(regions: RegionFocusService) {
    this.regions = regions;
  }

  public focusOn(id: string): void {
    document.getElementById(id)?.focus();
  }

  public removeFocused(id: string, next: string): WeakRef<object> {
    this.focusOn(id);
    const removed = new WeakRef(document.activeElement ?? document);
    this.focusOn(next);
    document.getElementById(id)?.remove();
    return removed;
  }

  public walk(step: number, count: number): string[] {
    return Array.from({ length: count }, () => {
      this.regions.move(step);
      return document.activeElement?.id ?? "none";
    });
  }
}

describe("RegionFocusService", () => {
  let root: HTMLElement;
  let regions: RegionFocusService;
  let fixture: RegionWalkFixture;

  beforeEach(() => {
    root = document.createElement("div");
    root.innerHTML = [
      "<nol-window-row><button id='search'>Search</button><button id='filter'>Filter</button></nol-window-row>",
      "<nol-toolbar-band></nol-toolbar-band>",
      "<nol-dock><nol-sash id='sash' tabindex='0'></nol-sash></nol-dock>",
      "<nol-tab-group><button id='tab'>Browser</button><nol-tab-slot><button id='address'>Address</button>",
      "<div class='nol-web-view'><button id='inside'>Inside</button><webview id='page' class='nol-web-view-guest' tabindex='-1'></webview></div>",
      "<div class='nol-web-view' style='visibility: hidden'><webview id='hidden' class='nol-web-view-guest' tabindex='-1'></webview></div>",
      "</nol-tab-slot></nol-tab-group>",
      "<nol-tab-group><button id='notes'>Notes</button></nol-tab-group>",
      "<nol-status-bar><button id='status'>Status</button></nol-status-bar>"
    ].join("");
    document.body.append(root);
    regions = TestBed.inject(RegionFocusService);
    fixture = new RegionWalkFixture(regions);
  });

  afterEach(() => {
    root.remove();
    vi.restoreAllMocks();
  });

  it("moves the focus forward through the regions, a view and the rest of its pane as two stops, past an empty region and a hidden view, and around again", () => {
    expect(fixture.walk(1, 6)).toEqual(["search", "address", "page", "notes", "status", "search"]);
    expect(regions.hasStops()).toBe(true);
  });

  it("passes over an inert region, its web view too, both ways, and stops there again once it is not inert", () => {
    const group = DomFixture.one(root, "nol-tab-group");
    group.inert = true;
    const places = [regions.indexOf(document.getElementById("page")), fixture.walk(1, 4), fixture.walk(-1, 3)];
    group.inert = false;

    expect(places).toEqual([-1, ["search", "notes", "status", "search"], ["status", "notes", "search"]]);
    expect(fixture.walk(1, 3)).toEqual(["address", "page", "notes"]);
  });

  it("finds the first stop of the region that holds an element, its group's own stop for one in a web view, none for no element or one in no region, and focuses a stop by its place, going around past the last, and none for no place or when there is no stop", () => {
    const places = [regions.indexOf(document.getElementById("notes")), regions.indexOf(document.getElementById("inside")), regions.indexOf(document.getElementById("page")), regions.indexOf(root), regions.indexOf(null)];
    regions.focusAt(3);
    const atNotes = document.activeElement?.id;
    document.getElementById("notes")?.parentElement?.remove();
    regions.focusAt(3);
    const afterRemoval = document.activeElement?.id;
    regions.focusAt(5);
    const around = document.activeElement?.id;
    regions.focusAt(-1);
    const atNoPlace = document.activeElement?.id;
    root.replaceChildren();
    regions.focusAt(0);

    expect([places, atNotes, afterRemoval, around, atNoPlace, document.activeElement?.tagName.toLowerCase()]).toEqual([[3, 1, 1, -1, -1], "notes", "status", "address", "address", "body"]);
  });

  it("doesn't keep a removed element that last had the focus in its region in memory", async () => {
    const removed = fixture.removeFocused("address", "search");
    await MemoryFixture.collectTwiceAsync();

    expect([removed.deref(), document.activeElement?.id]).toEqual([undefined, "search"]);
  });

  it("comes back to the element of a region that last had the focus, rather than its first one, as long as it is still there and focusable", () => {
    fixture.focusOn("filter");
    const around = fixture.walk(1, 5);
    fixture.focusOn("filter");
    regions.move(1);
    document.getElementById("filter")?.remove();
    const removed = fixture.walk(1, 4);
    fixture.focusOn("address");
    fixture.focusOn("search");
    document.getElementById("address")?.style.setProperty("display", "none");
    regions.move(1);

    expect([around, removed, document.activeElement?.id]).toEqual([["address", "page", "notes", "status", "filter"], ["page", "notes", "status", "search"], "tab"]);
  });

  it("keeps a group's own last element while the focus is in its view", () => {
    fixture.focusOn("inside");
    fixture.focusOn("tab");
    fixture.focusOn("page");
    document.getElementById("page")?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

    expect(fixture.walk(-1, 1)).toEqual(["tab"]);
  });

  it("remembers only an element in a region, and only an HTML one", () => {
    const outside = document.body.appendChild(document.createElement("button"));
    outside.focus();
    outside.remove();
    const shape = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    shape.setAttribute("tabindex", "0");
    document.getElementById("status")?.after(shape);
    shape.focus();
    const before = document.activeElement === shape;

    expect([before, fixture.walk(1, 5)]).toEqual([true, ["search", "address", "page", "notes", "status"]]);
  });

  it("passes over a dock's sash, which has no stop even after it had the focus", () => {
    fixture.focusOn("sash");
    const before = document.activeElement?.id;

    expect([before, fixture.walk(1, 6)]).toEqual(["sash", ["search", "address", "page", "notes", "status", "search"]]);
  });

  it("stops listening for the focus on the page once its injector is destroyed", () => {
    const adding = vi.spyOn(document, "addEventListener");
    TestBed.resetTestingModule();
    TestBed.inject(RegionFocusService);
    const options = adding.mock.calls.find(t => t[0] === "focusin")?.[2];
    const signal = typeof options === "object" ? options.signal : undefined;
    const before = signal?.aborted;
    TestBed.resetTestingModule();

    expect([before, signal?.aborted]).toEqual([false, true]);
  });

  it("moves the focus back through the same stops with a negative step, starting from the last one", () => {
    expect(fixture.walk(-1, 6)).toEqual(["status", "notes", "page", "address", "search", "status"]);
  });

  it("moves on from wherever the focus is in a stop: the tab strip counts as its group, and an element in the view's frame as the view", () => {
    fixture.focusOn("tab");
    regions.move(1);
    const fromTab = document.activeElement?.id;
    fixture.focusOn("inside");
    regions.move(1);
    const fromInside = document.activeElement?.id;
    fixture.focusOn("page");
    regions.move(-1);

    expect([fromTab, fromInside, document.activeElement?.id]).toEqual(["page", "notes", "address"]);
  });

  it("moves on from a view whose page holds the focus inside the guest's own tree, as a live web view does", () => {
    const guest = document.createElement("div");
    guest.id = "page";
    guest.className = "nol-web-view-guest";
    document.getElementById("page")?.replaceWith(guest);
    const frame = guest.attachShadow({ mode: "open" }).appendChild(document.createElement("iframe"));
    frame.contentWindow?.focus();
    const before = document.activeElement?.id;
    regions.move(1);

    expect([before, document.activeElement?.id]).toEqual(["page", "notes"]);
  });

  it("moves past a group whose page holds a view's toolbar band, which is no region of its own, and keeps the window's band one", () => {
    root.innerHTML = [
      "<nol-window-row><button id='search'>Search</button></nol-window-row>",
      "<nol-toolbar-band><button id='window-item'>Window</button></nol-toolbar-band>",
      "<nol-tab-group><button id='board'>Board</button><nol-tab-slot><nol-view-toolbar-band><nol-toolbar-band><button id='band-item'>Add</button></nol-toolbar-band></nol-view-toolbar-band>",
      "</nol-tab-slot></nol-tab-group>",
      "<nol-tab-group><button id='notes'>Notes</button></nol-tab-group>",
      "<nol-status-bar><button id='status'>Status</button></nol-status-bar>"
    ].join("");

    expect(fixture.walk(1, 6)).toEqual(["search", "window-item", "band-item", "notes", "status", "search"]);
  });

  it("makes the view a group's only stop when nothing else in the group is in the tab order", () => {
    root.innerHTML = [
      "<nol-tab-group><nol-tab-slot><div class='nol-web-view'><button id='inside'>Inside</button><webview id='page' class='nol-web-view-guest' tabindex='-1'></webview></div>",
      "<div class='nol-web-view' style='visibility: hidden'><webview class='nol-web-view-guest' tabindex='-1'></webview></div></nol-tab-slot></nol-tab-group>"
    ].join("");

    expect(fixture.walk(1, 2)).toEqual(["page", "page"]);
  });

  it("does nothing when no region has an element in the tab order", () => {
    root.innerHTML = "<nol-window-row></nol-window-row><nol-status-bar><button disabled>Off</button></nol-status-bar>";
    const before = document.activeElement;
    regions.move(1);

    expect([regions.hasStops(), document.activeElement]).toEqual([false, before]);
  });
});
