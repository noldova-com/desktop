/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Component, ErrorHandler, Injector } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { QualifiedName, WebViewDownloadRules, WebViewHistoryRules, WebViewPane, WebViewToolsDock } from "@noldova/desktop.protocol";

import { ContentPadding } from "../../../src/app/enums/content-padding";
import { ContributionMatch } from "../../../src/app/models/contribution-match";
import { Layout } from "../../../src/app/models/layout/layout";
import type { WebViewHandle } from "../../../src/app/models/web-view-handle";
import { LiveViewService } from "../../../src/app/services/live-view.service";
import { WebViewService } from "../../../src/app/services/web-view.service";
import { WindowPartHostService } from "../../../src/app/services/window-part-host.service";
import { Resources } from "../../../src/resources";
import { DomFixture } from "../../fixtures/dom.fixture";
import { LayoutFixture } from "../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../fixtures/layout-service.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { WindowPartHostFixture } from "../../fixtures/window-part-host.fixture";

@Component({
  selector: "nol-test-page",
  template: "<p></p>"
})
class TestPageComponent {
}

describe("DockedTools", () => {
  const { plan } = LayoutFixture;
  const width = 400;
  const height = 300;
  let bridge: PreloadBridgeFixture;
  let host: HTMLElement;
  let slot: HTMLElement;
  let handle: WebViewHandle;
  let errors: unknown[];
  let added: HTMLElement[];

  beforeEach(async () => {
    bridge = PreloadBridgeFixture.install();
    const parts = new WindowPartHostFixture();
    parts.contributions.set(plan.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default));
    errors = [];
    added = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: WindowPartHostService, useValue: parts },
        { provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } }
      ]
    });
    const registry = LayoutFixture.createRegistry();
    await LayoutServiceFixture.prepareAsync(registry, Layout.createDefault(registry).openDocument(plan));
    const liveViews = TestBed.inject(LiveViewService);
    slot = add({});
    host = add({ left: "20px", top: "30px", width: `${width}px`, height: `${height}px` });
    const plans = liveViews.show(plan, slot, false);
    await vi.waitFor(() => expect(plans.isLoaded()).toBe(true));
    TestBed.tick();
    handle = await TestBed.inject(WebViewService).openAsync("notes", new WebViewPane(QualifiedName.parse("notes.note"), "plan"), plan, "workspace-1", null,
      new WebViewDownloadRules(), new WebViewHistoryRules(), TestBed.inject(Injector), true);
    handle.mount(host);
    handle.show();
    TestBed.tick();
    bridge.webViewCalls.length = 0;
  });

  afterEach(() => {
    handle.close();
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const element of added)
      element.remove();
    PreloadBridgeFixture.remove();
  });

  function add(box: Readonly<Record<string, string>>, className: string = String.empty): HTMLElement {
    const element = document.createElement("div");
    element.className = className;
    Object.assign(element.style, { position: "fixed", ...box });
    document.body.append(element);
    added.push(element);
    return element;
  }

  function open(dock: WebViewToolsDock, share: number = 0.5): void {
    bridge.publishWebViewEvent({ module: "notes", view: handle.id, kind: "DeveloperTools", details: { isOpen: true, dock, share } });
    TestBed.tick();
  }

  function area(): HTMLElement {
    return DomFixture.one(host, ".nol-web-view-tools");
  }

  function boxOf(element: Element): readonly number[] {
    const box = element.getBoundingClientRect();
    return [box.left - 20, box.top - 30, box.width, box.height].map(t => Math.round(t));
  }

  function placed(): string | undefined {
    return bridge.webViewCalls.filter(t => t.startsWith("place-developer-tools")).at(-1);
  }

  function parts(): readonly (Readonly<Record<"x" | "y" | "width" | "height", number>> | null)[] {
    return bridge.webViewCalls.filter(t => t.startsWith("part-developer-tools")).map(t => JSON.parse(t.replace(/^\S+ \S+ \S+ /u, String.empty)) as Readonly<Record<"x" | "y" | "width" | "height", number>> | null);
  }

  function countCaptures(): number {
    return bridge.webViewCalls.filter(t => t.startsWith("capture-developer-tools")).length;
  }

  async function settleAsync(): Promise<void> {
    for (let calls = -1; calls !== bridge.webViewCalls.length;) {
      calls = bridge.webViewCalls.length;
      for (let i = 0; i < 2; i++)
        await new Promise(resolve => requestAnimationFrame(resolve));
    }
  }

  function sash(): HTMLElement {
    return DomFixture.one(area(), "[role=separator]");
  }

  it.each([
    [WebViewToolsDock.Bottom, [0, 0, 400, 180], [0, 180, 400, 120]],
    [WebViewToolsDock.Right, [0, 0, 240, 300], [240, 0, 160, 300]],
    [WebViewToolsDock.Left, [160, 0, 240, 300], [0, 0, 160, 300]]
  ])("puts the tools beside the page at %s, without a gap or an overlap, and tells the main process their place", async (dock, page, tools) => {
    open(dock, 0.4);

    expect([boxOf(handle.frame), boxOf(area()), handle.developerToolsDock]).toEqual([page, tools, dock]);
    await vi.waitFor(() => expect(placed()).toMatch(/ false$/u));
    const place: unknown = JSON.parse(placed()?.replace(/^\S+ \S+ \S+ (.*) false$/u, "$1") ?? "null");
    const box = DomFixture.one(area(), ":scope > :last-child").getBoundingClientRect();
    expect(place).toEqual({ x: Math.ceil(box.left), y: Math.ceil(box.top), width: Math.floor(box.right) - Math.ceil(box.left),
      height: Math.floor(box.bottom) - Math.ceil(box.top), hasKeyboard: true });
  });

  it("moves the tools to another side, and gives the page its room back in an own window and once they close", () => {
    open(WebViewToolsDock.Bottom);
    const atBottom = area();
    open(WebViewToolsDock.Right, 0.25);
    const atRight = [area() === atBottom, boxOf(handle.frame), boxOf(area())];
    open(WebViewToolsDock.Window);
    const inWindow = [host.querySelector(".nol-web-view-tools"), boxOf(handle.frame), handle.developerToolsDock, handle.hasDeveloperTools];
    open(WebViewToolsDock.Left);
    bridge.publishWebViewEvent({ module: "notes", view: handle.id, kind: "DeveloperTools", details: { isOpen: false } });

    expect(atRight).toEqual([true, [0, 0, 300, 300], [300, 0, 100, 300]]);
    expect(inWindow).toEqual([null, [0, 0, 400, 300], WebViewToolsDock.Window, true]);
    expect([host.querySelector(".nol-web-view-tools"), boxOf(handle.frame), handle.developerToolsDock, handle.hasDeveloperTools]).toEqual([null, [0, 0, 400, 300], null, false]);
  });

  it.each([
    [WebViewToolsDock.Bottom, "ArrowUp", "ArrowDown"],
    [WebViewToolsDock.Right, "ArrowLeft", "ArrowRight"],
    [WebViewToolsDock.Left, "ArrowRight", "ArrowLeft"]
  ])("grows and shrinks the tools at %s with their edge, keeps the share and stops at a tenth", (dock, grow, shrink) => {
    open(dock);
    const press = (key: string): void => {
      sash().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      TestBed.tick();
    };
    const sizeOf = (): number => dock === WebViewToolsDock.Bottom ? boxOf(area())[3] ?? 0 : boxOf(area())[2] ?? 0;
    const whole = dock === WebViewToolsDock.Bottom ? height : width;
    const before = sizeOf();
    press(grow);
    const grown = sizeOf();
    const kept = bridge.webViewCalls.filter(t => t.startsWith("keep-developer-tools")).at(-1)?.split(" ");
    for (let presses = 0; presses < whole; presses++)
      press(shrink);

    expect(before).toBe(whole / 2);
    expect(grown).toBeGreaterThan(before);
    expect([kept?.[1], Math.round(Number(kept?.[2]) * whole)]).toEqual([dock, grown]);
    expect(sizeOf()).toBe(whole / 10);
    expect([sash().getAttribute("aria-label"), sash().getAttribute("aria-valuenow")]).toEqual(["Resize the developer tools", dock === WebViewToolsDock.Left ? "10" : "90"]);
  });

  it("shows a picture of the tools before they go away for something drawn over them, and brings them back before the picture goes", async () => {
    open(WebViewToolsDock.Bottom);
    await vi.waitFor(() => expect(placed()).toMatch(/ false$/u));
    bridge.webViewCalls.length = 0;
    const panel = add({ left: "150px", top: "200px", width: "80px", height: "80px" }, "cdk-overlay-pane");
    await vi.waitFor(() => expect(placed()).toMatch(/ true$/u));
    const picture = DomFixture.one(area(), "img");
    const place = DomFixture.one(area(), ":scope > :last-child");
    const covered = [bridge.webViewCalls.map(t => t.split(" ")[0]), picture.hidden, boxOf(picture), picture.getAttribute("alt")];
    panel.remove();
    await vi.waitFor(() => expect(picture.hidden).toBe(true));

    expect(covered).toEqual([["capture-developer-tools", "place-developer-tools"], false, boxOf(place), ""]);
    expect(placed()).toMatch(/ false$/u);
  });

  it("keeps the tools live beside a dock over a part of them, follows its edge, and shows them whole again before the picture goes", async () => {
    open(WebViewToolsDock.Bottom);
    await vi.waitFor(() => expect(placed()).toMatch(/ false$/u));
    bridge.webViewCalls.length = 0;
    const dock = add({ left: "0", top: "0", width: "120px", height: "600px" }, "nol-dock-over");
    await vi.waitFor(() => expect(parts().at(-1)?.x).toBe(120));
    const order = bridge.webViewCalls.map(t => t.split(" ")[0]);
    const first = parts().at(-1);
    dock.style.width = "160px";
    window.dispatchEvent(new Event("resize"));
    await vi.waitFor(() => expect(parts().at(-1)?.x).toBe(160));
    const captures = bridge.webViewCalls.filter(t => t.startsWith("capture-developer-tools")).length;
    dock.remove();
    await vi.waitFor(() => expect(placed()).toMatch(/ false$/u));
    const { right, bottom } = DomFixture.one(area(), ":scope > :last-child").getBoundingClientRect();

    expect(order).toEqual(["capture-developer-tools", "place-developer-tools", "part-developer-tools"]);
    expect([(first?.x ?? 0) + (first?.width ?? 0), (first?.y ?? 0) + (first?.height ?? 0)]).toEqual([Math.floor(right), Math.floor(bottom)]);
    expect([captures, parts().at(-1)]).toEqual([1, null]);
    expect(bridge.webViewCalls.at(-1)).toBe(placed());
    await vi.waitFor(() => expect(DomFixture.one(area(), "img").hidden).toBe(true));
  });

  it("shows the free part at the next change, with nothing moved, when it couldn't be shown the first time", async () => {
    open(WebViewToolsDock.Bottom);
    await vi.waitFor(() => expect(placed()).toMatch(/ false$/u));
    const show = vi.spyOn(bridge, "showDeveloperToolsPart").mockResolvedValueOnce(false);
    add({ left: "0", top: "0", width: "120px", height: "600px" }, "nol-dock-over");
    await vi.waitFor(() => expect(show).toHaveBeenCalled());
    window.dispatchEvent(new Event("resize"));

    await vi.waitFor(() => expect(parts().at(-1)?.x).toBe(120));
  });

  it.each([true, false])("tries again by itself without a picture only when the free part isn't shown, shown: %s", async isShown => {
    bridge.developerToolsPicture = String.empty;
    let asked = 0;
    vi.spyOn(bridge, "showDeveloperToolsPart").mockImplementation((_module, _view, part) => {
      if (Object.isNull(part))
        return Promise.resolve(true);
      asked++;
      return Promise.resolve(isShown);
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    open(WebViewToolsDock.Bottom);
    add({ left: "0", top: "0", width: "120px", height: "600px" }, "nol-dock-over");
    await vi.waitFor(() => expect(placed()).toMatch(/ true$/u));
    await settleAsync();
    const captures = countCaptures();
    const askedBefore = asked;
    await vi.advanceTimersByTimeAsync(Resources.toolsPictureWait);
    await settleAsync();

    expect(askedBefore).toBeGreaterThan(0);
    expect(countCaptures() > captures).toBe(!isShown);
    expect(asked > askedBefore).toBe(!isShown);
  });

  it("puts a new picture in place of the live part while a menu lies over it too, and shows the part again after it", async () => {
    open(WebViewToolsDock.Bottom);
    add({ left: "0", top: "0", width: "120px", height: "600px" }, "nol-dock-over");
    await vi.waitFor(() => expect(parts().at(-1)?.x).toBe(120));
    bridge.webViewCalls.length = 0;
    const menu = add({ left: "150px", top: "200px", width: "80px", height: "80px" }, "cdk-overlay-pane");
    await vi.waitFor(() => expect(bridge.webViewCalls.map(t => t.split(" ")[0])).toEqual(["part-developer-tools", "capture-developer-tools"]));
    const under = parts();
    menu.remove();
    await vi.waitFor(() => expect(parts().at(-1)?.x).toBe(120));

    expect(under).toEqual([null]);
    expect(DomFixture.one(area(), "img").hidden).toBe(false);
  });

  it("takes the live part away before a later picture when the first one failed, and shows it again after it", async () => {
    const good = bridge.developerToolsPicture;
    bridge.developerToolsPicture = String.empty;
    open(WebViewToolsDock.Bottom);
    add({ left: "0", top: "0", width: "120px", height: "600px" }, "nol-dock-over");
    await vi.waitFor(() => expect(parts().at(-1)?.x).toBe(120));
    const picture = DomFixture.one(area(), "img");
    const isHidden = picture.hidden;
    bridge.developerToolsPicture = good;
    window.dispatchEvent(new Event("resize"));
    await vi.waitFor(() => expect(picture.hidden).toBe(false));
    await vi.waitFor(() => expect(parts().at(-1)?.x).toBe(120));
    const calls = bridge.webViewCalls.map(t => t.replace(` notes ${handle.id}`, String.empty));

    expect(isHidden).toBe(true);
    expect(calls[calls.lastIndexOf("capture-developer-tools") - 1]).toBe("part-developer-tools null");
  });

  it("shows the live part again once the tools have a new size or are told anything else", async () => {
    open(WebViewToolsDock.Bottom);
    add({ left: "0", top: "0", width: "120px", height: "600px" }, "nol-dock-over");
    await vi.waitFor(() => expect(parts().at(-1)?.x).toBe(120));
    bridge.webViewCalls.length = 0;
    host.style.width = "360px";
    await vi.waitFor(() => expect(parts().at(-1)?.width).toBe(260));
    const resized = [parts()[0], bridge.webViewCalls.filter(t => t.startsWith("capture-developer-tools")).length];
    bridge.webViewCalls.length = 0;
    add({ left: "0", top: "0", width: "10px", height: "10px" }, "cdk-dialog-container");
    await vi.waitFor(() => expect(bridge.webViewCalls.map(t => t.split(" ")[0])).toEqual(["place-developer-tools", "part-developer-tools"]));

    expect(resized).toEqual([null, 1]);
  });

  it("takes a new picture when the tools' size changes while they are away, and only then", async () => {
    open(WebViewToolsDock.Bottom);
    add({ left: "150px", top: "200px", width: "80px", height: "80px" }, "cdk-overlay-pane");
    await vi.waitFor(() => expect(placed()).toMatch(/ true$/u));
    const captures = (): number => bridge.webViewCalls.filter(t => t.startsWith("capture-developer-tools")).length;
    const first = captures();
    window.dispatchEvent(new Event("resize"));
    host.style.width = "360px";
    await vi.waitFor(() => expect(captures()).toBe(2));
    await vi.waitFor(() => expect(boxOf(DomFixture.one(area(), "img"))[2]).toBe(360));

    expect(first).toBe(1);
  });

  it("takes the first picture only once the tools have their size there, when something is drawn over them as they come", async () => {
    add({ left: "150px", top: "200px", width: "80px", height: "80px" }, "cdk-overlay-pane");
    open(WebViewToolsDock.Bottom);
    await vi.waitFor(() => expect(DomFixture.one(area(), "img").hidden).toBe(false));

    expect(bridge.webViewCalls.map(t => t.split(" ")[0])).toEqual(["place-developer-tools", "capture-developer-tools"]);
    expect(placed()).toMatch(/ true$/u);
  });

  it("goes away without a picture when there is none", async () => {
    bridge.developerToolsPicture = String.empty;
    open(WebViewToolsDock.Bottom);
    add({ left: "150px", top: "200px", width: "80px", height: "80px" }, "cdk-overlay-pane");
    await vi.waitFor(() => expect(placed()).toMatch(/ true$/u));

    expect(DomFixture.one(area(), "img").hidden).toBe(true);
  });

  it("takes the picture later, while something is still drawn over the tools, when there was none at first", async () => {
    const picture = bridge.developerToolsPicture;
    bridge.developerToolsPicture = String.empty;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    open(WebViewToolsDock.Bottom);
    add({ left: "150px", top: "200px", width: "80px", height: "80px" }, "cdk-overlay-pane");
    await vi.waitFor(() => expect(placed()).toMatch(/ true$/u));
    await vi.advanceTimersByTimeAsync(Resources.toolsPictureWait * 6);
    bridge.developerToolsPicture = picture;
    await vi.advanceTimersByTimeAsync(Resources.toolsPictureWait);
    vi.useRealTimers();

    await vi.waitFor(() => expect(DomFixture.one(area(), "img").hidden).toBe(false));
    expect(boxOf(DomFixture.one(area(), "img"))).toEqual(boxOf(DomFixture.one(area(), ":scope > :last-child")));
  });

  it.each([[WebViewToolsDock.Right, WebViewToolsDock.Left], [WebViewToolsDock.Left, WebViewToolsDock.Right]])(
    "keeps the picture in the tools' place when they move from %s to %s at the same size while it is taken", async (before, after) => {
      open(before);
      await vi.waitFor(() => expect(placed()).toMatch(/ false$/u));
      let answer: (picture: string) => void = () => undefined;
      const capture = vi.spyOn(bridge, "captureDeveloperTools").mockReturnValueOnce(new Promise<string>(resolve => answer = resolve));
      add({ inset: "0" }, "cdk-overlay-pane");
      await vi.waitFor(() => expect(capture).toHaveBeenCalledTimes(1));
      open(after);
      answer(bridge.developerToolsPicture);
      const picture = DomFixture.one(area(), "img");
      await vi.waitFor(() => expect(picture.hidden).toBe(false));
      await vi.waitFor(() => expect(placed()).toMatch(/ true$/u));

      expect(boxOf(area())[0]).toBe(after === WebViewToolsDock.Left ? 0 : width / 2);
      expect(boxOf(picture)).toEqual(boxOf(DomFixture.one(area(), ":scope > :last-child")));
    });

  it("hides the picture with the tools when their page hides while it is taken", async () => {
    open(WebViewToolsDock.Bottom);
    await vi.waitFor(() => expect(placed()).toMatch(/ false$/u));
    let answer: (picture: string) => void = () => undefined;
    const capture = vi.spyOn(bridge, "captureDeveloperTools").mockReturnValueOnce(new Promise<string>(resolve => answer = resolve));
    add({ inset: "0" }, "cdk-overlay-pane");
    await vi.waitFor(() => expect(capture).toHaveBeenCalledTimes(1));
    handle.hide();
    answer(bridge.developerToolsPicture);
    await vi.waitFor(() => expect(placed()).toBe(`place-developer-tools notes ${handle.id} null false`));

    await vi.waitFor(() => expect(DomFixture.one(area(), "img").hidden).toBe(true));
    expect([area().style.visibility, errors]).toEqual(["hidden", []]);
  });

  it("goes away behind a damaged picture too, reports nothing, keeps the picture hidden and shows the next good one", async () => {
    const picture = bridge.developerToolsPicture;
    bridge.developerToolsPicture = "data:image/png;base64,AAAA";
    open(WebViewToolsDock.Bottom);
    add({ left: "150px", top: "200px", width: "80px", height: "80px" }, "cdk-overlay-pane");

    await vi.waitFor(() => expect(placed()).toMatch(/ true$/u));
    const isHidden = DomFixture.one(area(), "img").hidden;
    bridge.developerToolsPicture = picture;
    await vi.waitFor(() => expect(DomFixture.one(area(), "img").hidden).toBe(false), { timeout: 5000 });

    expect([isHidden, errors]).toEqual([true, []]);
  });

  it.each([
    ["hidden", (): void => void host.style.setProperty("display", "none")],
    ["taken out of its host", (): void => area().remove()]
  ])("keeps the share when the edge is moved while the area is %s and has no room to share", (_state, leave) => {
    open(WebViewToolsDock.Bottom, 0.4);
    const edge = sash();
    leave();
    edge.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));

    expect(bridge.webViewCalls.filter(t => t.startsWith("keep-developer-tools"))).toEqual([]);
  });

  it("keeps the keyboard from the tools while a dialog is open", async () => {
    open(WebViewToolsDock.Bottom);
    await vi.waitFor(() => expect(placed()).toContain("\"hasKeyboard\":true"));
    const dialog = add({ left: "0", top: "0", width: "10px", height: "10px" }, "cdk-dialog-container");
    await vi.waitFor(() => expect(placed()).toContain("\"hasKeyboard\":false"));
    dialog.remove();

    await vi.waitFor(() => expect(placed()).toContain("\"hasKeyboard\":true"));
  });

  it("goes away under the label of a dragged tab that the page draws, as when there is no layer", async () => {
    open(WebViewToolsDock.Bottom);
    await vi.waitFor(() => expect(placed()).toMatch(/ false$/u));
    const { left, top } = area().getBoundingClientRect();
    const label = add({ left: `${left + 5}px`, top: `${top + 5}px`, width: "20px", height: "10px" }, "nol-drag-label");
    await vi.waitFor(() => expect(placed()).toMatch(/ true$/u));
    label.remove();

    await vi.waitFor(() => expect(placed()).toMatch(/ false$/u));
  });

  it("hides the tools with their page and shows them with it again", async () => {
    open(WebViewToolsDock.Bottom);
    await vi.waitFor(() => expect(placed()).toMatch(/ false$/u));
    handle.hide();
    await vi.waitFor(() => expect(placed()).toBe(`place-developer-tools notes ${handle.id} null false`));
    const hidden = area().style.visibility;
    handle.show();

    await vi.waitFor(() => expect(placed()).toContain("\"width\""));
    expect([hidden, area().style.visibility]).toEqual(["hidden", "visible"]);
  });

  it.each(["width", "height"])("hides the tools while their page has no %s", async length => {
    open(WebViewToolsDock.Bottom);
    await vi.waitFor(() => expect(placed()).toContain("\"width\""));
    host.style.setProperty(length, "0");

    await vi.waitFor(() => expect(placed()).toBe(`place-developer-tools notes ${handle.id} null false`));
  });

  it("goes with the page to another host", async () => {
    open(WebViewToolsDock.Bottom);
    const other = add({ left: "30px", top: "40px", width: "200px", height: "100px" });
    handle.mount(other);
    handle.dockedTools?.mount();

    expect(other.querySelectorAll(".nol-web-view-tools")).toHaveLength(1);
    await vi.waitFor(() => expect(placed()).toContain("\"width\":200"));
  });

  it("reports a refused picture and places the tools again at the next change", async () => {
    open(WebViewToolsDock.Bottom);
    await vi.waitFor(() => expect(placed()).toMatch(/ false$/u));
    const failure = new Error("The tools are gone.");
    vi.spyOn(bridge, "captureDeveloperTools").mockRejectedValueOnce(failure);
    add({ left: "150px", top: "200px", width: "80px", height: "80px" }, "cdk-overlay-pane");
    await vi.waitFor(() => expect(errors).toEqual([failure]));
    window.dispatchEvent(new Event("resize"));

    await vi.waitFor(() => expect(placed()).toMatch(/ true$/u));
  });

  it("ends once with the view, and tells nothing after it", async () => {
    open(WebViewToolsDock.Bottom);
    const tools = handle.dockedTools;
    await vi.waitFor(() => expect(placed()).toMatch(/ false$/u));
    handle.close();
    bridge.webViewCalls.length = 0;
    tools?.end();
    tools?.update();
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

    expect([bridge.webViewCalls, handle.dockedTools, handle.developerToolsDock, host.querySelector(".nol-web-view-tools")]).toEqual([[], null, null, null]);
  });
});
