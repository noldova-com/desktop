/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Component, ErrorHandler, InjectionToken, Injector, type Type, inject } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { userEvent } from "vitest/browser";

import { ArgumentException } from "@noldova/context.exceptions";
import {
  QualifiedName, WebViewAction, WebViewDownload, WebViewDownloadRules, WebViewDownloads, WebViewDownloadState, type WebViewEvent, WebViewEventKind, WebViewHistoryRules, WebViewNavigationKind, WebViewPane,
  WebViewPermissionAnswer
} from "@noldova/desktop.protocol";

import { ContentPadding } from "../../../src/app/enums/content-padding";
import { PanelEdge } from "../../../src/app/enums/panel-edge";
import { WebViewDismissal } from "../../../src/app/enums/web-view-dismissal";
import { PageBoxKind } from "../../../src/app/enums/page-box-kind";
import { WebViewInputKind } from "../../../src/app/enums/web-view-input-kind";
import { WebViewClosedException } from "../../../src/app/exceptions/web-view-closed.exception";
import { WebViewNotOpenedException } from "../../../src/app/exceptions/web-view-not-opened.exception";
import type { IWebViewLink } from "../../../src/app/interfaces/i-web-view-link";
import { CommandContribution } from "../../../src/app/models/command-contribution";
import { ContributionMatch } from "../../../src/app/models/contribution-match";
import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { Layout } from "../../../src/app/models/layout/layout";
import { SplitDropTarget } from "../../../src/app/models/layout/split-drop-target";
import type { WebViewHandle } from "../../../src/app/models/web-view-handle";
import { LayerPressService } from "../../../src/app/services/layer-press.service";
import { PersonPressService } from "../../../src/app/services/person-press.service";
import { AutomaticFocusService } from "../../../src/app/services/automatic-focus.service";
import { CommandService } from "../../../src/app/services/command.service";
import { LayoutService } from "../../../src/app/services/layout.service";
import { LiveViewService } from "../../../src/app/services/live-view.service";
import { MenuBarService } from "../../../src/app/services/menu-bar.service";
import { OpenPanesService } from "../../../src/app/services/open-panes.service";
import { PaneKeysService } from "../../../src/app/services/pane-keys.service";
import { TabDragService } from "../../../src/app/services/tab-drag.service";
import { TabFocusService } from "../../../src/app/services/tab-focus.service";
import { WebViewService } from "../../../src/app/services/web-view.service";
import { WindowPartHostService } from "../../../src/app/services/window-part-host.service";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";
import { DomFixture } from "../../fixtures/dom.fixture";
import { LayoutFixture } from "../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../fixtures/layout-service.fixture";
import { PointerFixture } from "../../fixtures/pointer.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { WindowPartHostFixture } from "../../fixtures/window-part-host.fixture";

@Component({
  selector: "nol-test-page",
  template: "<p></p>"
})
class TestPageComponent {
}

const LAYER_NAME = new InjectionToken<string>("layer name");

@Component({
  selector: "nol-test-mark",
  template: "<p class=\"nol-test-mark\">{{ name }}</p>"
})
class TestMarkComponent {
  protected readonly name: string = inject(LAYER_NAME);
}

@Component({
  selector: "nol-test-broken-mark",
  template: "<p></p>"
})
class TestBrokenMarkComponent {
  public constructor() {
    throw new Error("The mark has no activity.");
  }
}

describe("WebViewService", () => {
  const { plan, todo } = LayoutFixture;
  const pane = new WebViewPane(QualifiedName.parse("notes.note"), "plan");
  let bridge: PreloadBridgeFixture;
  let parts: WindowPartHostFixture;
  let service: WebViewService;
  let liveViews: LiveViewService;
  let slot: HTMLElement;
  let host: HTMLElement;
  let errors: unknown[];

  beforeEach(async () => {
    bridge = PreloadBridgeFixture.install();
    parts = new WindowPartHostFixture();
    for (const tab of [plan, todo])
      parts.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default));
    errors = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: WindowPartHostService, useValue: parts },
        { provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } }
      ]
    });
    const registry = LayoutFixture.createRegistry();
    await LayoutServiceFixture.prepareAsync(registry, [plan, todo].reduce((layout, tab) => layout.openDocument(tab), Layout.createDefault(registry)));
    service = TestBed.inject(WebViewService);
    liveViews = TestBed.inject(LiveViewService);
    slot = document.createElement("div");
    document.body.append(slot);
    host = document.createElement("div");
    Object.assign(host.style, { position: "fixed", left: "1.5rem", top: "2rem", width: "20rem", height: "12.5rem" });
    document.body.append(host);
    const todos = liveViews.show(todo, slot, false);
    await vi.waitFor(() => expect(todos.isLoaded()).toBe(true));
    liveViews.hide(todo, slot);
    const plans = liveViews.show(plan, slot, false);
    await vi.waitFor(() => expect(plans.isLoaded()).toBe(true));
    TestBed.tick();
    bridge.webViewCalls.length = 0;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    AppearanceFixture.reset();
    host.remove();
    slot.remove();
    PreloadBridgeFixture.remove();
  });

  function openAsync(injector: Injector = TestBed.inject(Injector)): Promise<WebViewHandle> {
    return service.openAsync("notes", pane, plan, "workspace-1", null, new WebViewDownloadRules(), new WebViewHistoryRules(), injector);
  }

  function attach(handle: WebViewHandle, contentsId: number): void {
    handle.guest.getWebContentsId = (): number => contentsId;
    handle.guest.dispatchEvent(new Event("dom-ready"));
  }

  function control(handle: WebViewHandle, isControlled: boolean): void {
    bridge.publishWebViewEvent({ module: "notes", view: handle.id, kind: "Controlled", details: { isControlled } });
  }

  function rem(value: number): number {
    return value / Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  }

  function boxOf(element: Element): readonly number[] {
    const box = element.getBoundingClientRect();
    return [box.left, box.top, box.width, box.height].map(t => rem(t));
  }

  function layerInjector(): Injector {
    return Injector.create({ providers: [{ provide: LAYER_NAME, useValue: "Ada clicks Save" }], parent: TestBed.inject(Injector) });
  }

  it("opens a view for an open pane, hidden and unmounted, as a webview element in the main process's partition that names its view, and refuses a pane that isn't open or a view the main process refuses", async () => {
    const handle = await openAsync();
    TestBed.inject(LayoutService).close(todo);
    TestBed.tick();
    const closedPane = await service.openAsync("notes", new WebViewPane(QualifiedName.parse("notes.note"), "todo"), todo, "workspace-1", null,
      new WebViewDownloadRules(), new WebViewHistoryRules(), TestBed.inject(Injector)).catch((error: unknown) => error);
    bridge.isWebViewOpened = false;
    const refused = await openAsync().catch((error: unknown) => error);

    expect([handle.id, handle.pane.toJson(), handle.profileKey, handle.isClosed]).toEqual(["1", { name: "notes.note", instance: "plan" }, "workspace-1", false]);
    expect([handle.guest.localName, handle.guest.getAttributeNames().sort(), handle.guest.getAttribute("partition"), handle.guest.getAttribute("src"),
      handle.guest.getAttribute("webpreferences")])
      .toEqual(["webview", ["allowpopups", "class", "partition", "src", "style", "webpreferences"], "persist:notes.workspace-1", "about:blank", "noldovaView=view:1"]);
    expect([handle.guest.parentElement, handle.frame.isConnected, handle.frame.style.visibility]).toEqual([handle.frame, false, "hidden"]);
    expect(closedPane).toBeInstanceOf(WebViewNotOpenedException);
    expect(refused).toBeInstanceOf(WebViewNotOpenedException);
    expect(bridge.webViewCalls).toEqual(["open notes {\"name\":\"notes.note\",\"instance\":\"plan\"} workspace-1", "open notes {\"name\":\"notes.note\",\"instance\":\"plan\"} workspace-1"]);
  });

  it("tells the main process the address a view starts at only where its tab shows, so a tab opened behind another starts without it", async () => {
    const openAtAsync = (tab: DocumentTab): Promise<WebViewHandle> => service.openAsync("notes", new WebViewPane(QualifiedName.parse("notes.note"), tab.instance), tab, "workspace-1", null,
      new WebViewDownloadRules(), new WebViewHistoryRules(null, false, null, false, false, "https://example.com/"), TestBed.inject(Injector));

    await openAtAsync(plan);
    await openAtAsync(todo);

    expect(bridge.webViewCalls.filter(t => t.startsWith("open "))).toEqual([
      "open notes {\"name\":\"notes.note\",\"instance\":\"plan\"} workspace-1 history  false  false false starting at https://example.com/",
      "open notes {\"name\":\"notes.note\",\"instance\":\"todo\"} workspace-1"
    ]);
  });

  it("keeps a view's element unseen until its first page commits, and again after the element attaches anew, so its empty start never shows", async () => {
    const { guest } = await openAsync();
    const seen = (): boolean => guest.style.opacity !== "0";
    const commit = (url: string, isMainFrame: boolean = true): boolean => {
      guest.dispatchEvent(Object.assign(new Event("load-commit"), { url, isMainFrame }));
      return seen();
    };
    const attachAnew = (): boolean => {
      guest.dispatchEvent(new Event("did-attach"));
      return seen();
    };

    expect([seen(), attachAnew(), commit(""), commit("about:blank"), commit("https://ada.example/frame", false), commit("https://ada.example/")])
      .toEqual([false, false, false, false, false, true]);
    expect([commit("about:blank"), attachAnew(), commit("https://ada.example/")]).toEqual([true, false, true]);
  });

  it("keeps the names and passwords of addresses out of the view's element and the events the engine raises on it", async () => {
    const { guest } = await openAsync();
    const heard: unknown[] = [];
    guest.addEventListener("load-commit", ({ type, isTrusted, ...details }) => heard.push([type, isTrusted, details]));
    const whole = "https://ada:o'hara%20@ada.example/plan?by=ada@ada.example", shown = "https://ada.example/plan?by=ada@ada.example";

    guest.setAttribute("src", whole);
    guest.setAttribute("useragent", whole);
    const wasHandled = guest.dispatchEvent(Object.assign(new Event("load-commit"), { url: whole, title: `Panel at ${whole} today`, isMainFrame: true, params: { linkURL: whole, x: 3 }, icons: [whole, shown], frame: null }));

    expect([guest.getAttribute("src"), guest.getAttribute("useragent"), wasHandled]).toEqual([shown, whole, true]);
    expect(heard).toEqual([["load-commit", false, { url: shown, title: `Panel at ${shown} today`, isMainFrame: true, params: { linkURL: shown, x: 3 }, icons: [shown, shown], frame: null }]]);
  });

  it("tells which keys each open view's pane declares, until the view closes", async () => {
    bridge.openedViewKeys = ["Mod+L", "F6"];
    const handle = await openAsync();
    const panes = TestBed.inject(PaneKeysService);
    const open = panes.keys().map(([module, key]) => `${module} ${key.text}`);
    service.close(handle);

    expect([open, panes.keys()]).toEqual([["notes Mod+L", "notes F6"], []]);
  });

  describe("moves through a pane's own history", () => {
    let content: HTMLElement;
    let field: HTMLInputElement;
    let heard: string[];

    beforeEach(() => {
      bridge.isHistoryDeclared = true;
      heard = [];
      content = document.createElement("div");
      content.dataset["tabContent"] = plan.key;
      Object.assign(content.style, { position: "fixed", left: "0", top: "0", width: "50vw", height: "100vh" });
      field = document.createElement("input");
      host.style.position = "static";
      content.append(field, host);
      document.body.append(content);
    });

    afterEach(() => {
      content.remove();
    });

    async function openHeardAsync(name: string): Promise<WebViewHandle> {
      const handle = await openAsync();
      handle.mount(host);
      handle.subscribe(t => {
        if (t.kind === WebViewEventKind.History)
          heard.push(`${name} ${String(t.details["action"])}`);
      });
      return handle;
    }

    function letGo(target: Element, button: number): void {
      target.dispatchEvent(new MouseEvent("mouseup", { button, bubbles: true, cancelable: true }));
    }

    function press(target: Element, code: string, init: KeyboardEventInit): boolean {
      const event = new KeyboardEvent("keydown", { key: code, code, bubbles: true, cancelable: true, ...init });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    }

    it("tells the pane under the mouse of its side buttons, and none for another button, a press the pane handled or one over no pane", async () => {
      const handle = await openHeardAsync("plan");

      letGo(field, 3);
      letGo(handle.frame, 4);
      const pressed = [...heard];
      letGo(field, 0);
      letGo(field, 1);
      letGo(document.body, 3);
      document.documentElement.dispatchEvent(new MouseEvent("mouseup", { button: 3 }));
      document.dispatchEvent(new MouseEvent("mouseup", { button: 3 }));
      content.addEventListener("mouseup", t => t.preventDefault(), { once: true });
      letGo(field, 3);
      content.dataset["tabContent"] = todo.key;
      letGo(field, 3);

      expect(pressed).toEqual(["plan Back", "plan Forward"]);
      expect(heard).toEqual(pressed);
    });

    it("moves the view the pane shows, or its last one, and none once it closed", async () => {
      const first = await openHeardAsync("first");
      const second = await openHeardAsync("second");

      letGo(field, 3);
      first.show();
      letGo(field, 3);
      first.close();
      letGo(field, 3);
      second.close();
      letGo(field, 3);

      expect(heard).toEqual(["second Back", "first Back", "second Back"]);
    });

    it("moves the pane at the place the main process names, and none at another", async () => {
      await openHeardAsync("plan");

      bridge.publishHistoryPress({ action: "Forward", x: 0.25, y: 0.5 });
      bridge.publishHistoryPress({ action: "Back", x: 0.75, y: 0.5 });
      bridge.publishHistoryPress({ action: "Back", x: 2, y: 2 });

      expect(heard).toEqual(["plan Forward"]);
    });

    it("moves the pane with the focus by the system's keys once per press, and leaves them to a text field on Windows and Linux", async () => {
      const button = document.createElement("button");
      content.append(button);
      await openHeardAsync("plan");
      const reached: string[] = [];
      const reach = (event: KeyboardEvent): number => reached.push(event.code);
      document.addEventListener("keydown", reach);

      const back = press(button, "ArrowLeft", { altKey: true });
      const again = press(button, "ArrowLeft", { altKey: true, repeat: true });
      const composing = press(button, "ArrowLeft", { altKey: true, isComposing: true });
      const inField = press(field, "ArrowRight", { altKey: true });
      const elsewhere = press(document.body, "ArrowRight", { altKey: true });
      content.addEventListener("keydown", t => t.preventDefault(), { once: true });
      const handled = press(button, "ArrowRight", { altKey: true });
      const other = press(button, "ArrowUp", { altKey: true });
      document.removeEventListener("keydown", reach);

      expect([back, again, composing, inField, elsewhere, handled, other]).toEqual([true, true, false, false, false, true, false]);
      expect(reached).toEqual(["ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowRight", "ArrowRight", "ArrowUp"]);
      expect(heard).toEqual(["plan Back"]);
    });

    it("moves the pane from a text field too on macOS, where the keys mean nothing for text", async () => {
      bridge.platform = "darwin";
      await openHeardAsync("plan");

      expect([press(field, "BracketLeft", { metaKey: true }), press(field, "BracketRight", { metaKey: true }), press(field, "ArrowLeft", { altKey: true })]).toEqual([true, true, false]);
      expect(heard).toEqual(["plan Back", "plan Forward"]);
    });

    it("leaves every press where it was in a pane that doesn't declare its own history", async () => {
      bridge.isHistoryDeclared = false;
      await openHeardAsync("plan");

      letGo(field, 3);
      bridge.publishHistoryPress({ action: "Back", x: 0.25, y: 0.5 });

      expect(press(content, "ArrowLeft", { altKey: true })).toBe(false);
      expect(heard).toEqual([]);
    });

    it("listens no more once the window ends", async () => {
      await openHeardAsync("plan");

      TestBed.resetTestingModule();
      letGo(field, 3);

      expect(press(content, "ArrowLeft", { altKey: true })).toBe(false);
      expect(heard).toEqual([]);
    });
  });

  it("refuses a view the main process opened with no partition, and closes it, keeping its session", async () => {
    bridge.webViewPartition = " ";
    const blank = await openAsync().catch((error: unknown) => error);
    bridge.webViewPartition = 7;
    const notText = await openAsync().catch((error: unknown) => error);

    expect(blank).toBeInstanceOf(WebViewNotOpenedException);
    expect(notText).toBeInstanceOf(Error);
    expect(bridge.webViewCalls.filter(t => !t.startsWith("open"))).toEqual(["close notes 1 keeping its session"]);
  });

  it("fills the part's element with the view, follows its size, and moves the view to another element", async () => {
    const handle = await openAsync();
    const other = document.body.appendChild(document.createElement("div"));
    Object.assign(other.style, { position: "fixed", left: "30rem", top: "1rem", width: "10rem", height: "6rem" });

    handle.mount(host);
    handle.mount(host);
    handle.show();
    const filled = [boxOf(handle.frame), boxOf(handle.guest)];
    host.style.width = "25rem";
    const grown = boxOf(handle.guest);
    handle.mount(other);
    const moved = [boxOf(handle.guest), host.childElementCount, other.childElementCount];
    other.remove();

    expect(filled).toEqual([[1.5, 2, 20, 12.5], [1.5, 2, 20, 12.5]]);
    expect(grown).toEqual([1.5, 2, 25, 12.5]);
    expect(moved).toEqual([[30, 1, 10, 6], 0, 1]);
    expect(bridge.webViewCalls.filter(t => !t.startsWith("open"))).toEqual([]);
  });

  it("shows a view while its part shows it and its pane shows, one view of a pane at a time, keeping each in place, and closes it with its pane", async () => {
    const first = await openAsync();
    const second = await openAsync();
    first.mount(host);
    second.mount(host);
    const visibility = (): string[] => [first, second].map(t => getComputedStyle(t.guest).visibility);

    first.show();
    const firstShown = visibility();
    second.show();
    const secondShown = visibility();
    liveViews.hide(plan, slot);
    TestBed.tick();
    const paneHidden = visibility();
    liveViews.show(plan, slot, false);
    TestBed.tick();
    const paneShown = visibility();
    second.hide();
    const hidden = visibility();
    const boxes = [first, second].map(t => boxOf(t.guest));
    TestBed.inject(LayoutService).close(plan);
    liveViews.hide(plan, slot);
    TestBed.tick();

    expect([firstShown, secondShown, paneHidden, paneShown, hidden]).toEqual([
      ["visible", "hidden"], ["hidden", "visible"], ["hidden", "hidden"], ["hidden", "visible"], ["hidden", "hidden"]
    ]);
    expect(boxes).toEqual([[1.5, 2, 20, 12.5], [1.5, 2, 20, 12.5]]);
    expect(bridge.webViewCalls.filter(t => !t.startsWith("open"))).toEqual(["close notes 1", "close notes 2"]);
    expect([first.isClosed, second.isClosed, host.childElementCount]).toEqual([true, true, 0]);
  });

  async function closeBehindAsync(content: Promise<Type<unknown>>): Promise<WebViewHandle> {
    const loading = new DocumentTab("notes.note", "loading");
    parts.contributions.set(loading.key, new ContributionMatch(() => content, null, ContentPadding.Default));
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const layout = TestBed.inject(LayoutService);
    layout.openDocument(loading);
    layout.close(plan);
    liveViews.hide(plan, slot);
    liveViews.show(loading, slot, false);
    TestBed.tick();
    return handle;
  }

  it("keeps a closed tab's view in sight while the next tab's content loads, and closes it once that renders", async () => {
    let load: (type: Type<unknown>) => void = () => undefined;
    const handle = await closeBehindAsync(new Promise(resolve => {
      load = resolve;
    }));
    const kept = [handle.isClosed, handle.isShown, handle.frame.isConnected, getComputedStyle(handle.guest).visibility];

    load(TestPageComponent);
    await vi.waitFor(() => expect(handle.isClosed).toBe(true));

    expect(kept).toEqual([false, true, true, "visible"]);
    expect([host.childElementCount, bridge.webViewCalls.filter(t => t.startsWith("close"))]).toEqual([0, ["close notes 1"]]);
  });

  it("closes a closed tab's kept view when the tab opens again, but not one opened in it after that", async () => {
    const handle = await closeBehindAsync(new Promise(() => undefined));

    TestBed.inject(LayoutService).openDocument(plan);
    TestBed.tick();
    const next = await openAsync();
    TestBed.tick();

    expect([handle.isClosed, next.isClosed, bridge.webViewCalls.filter(t => t.startsWith("close"))]).toEqual([true, false, ["close notes 1"]]);
  });

  it("keeps a view's element and its page in the window while another tab of its slot shows, out of sight and inert, and shows it again with no new page", async () => {
    const handle = await openAsync();
    const content = liveViews.show(plan, slot, false).element;
    const pane = document.createElement("div");
    Object.assign(pane.style, { position: "relative", width: "20rem", height: "12.5rem" });
    content.append(pane);
    handle.mount(pane);
    attach(handle, 7);
    handle.show();
    await vi.waitFor(() => expect(bridge.webViewCalls.filter(t => !t.startsWith("open"))).toEqual(["attach notes 1 7"]));

    liveViews.hide(plan, slot);
    liveViews.show(todo, slot, false);
    TestBed.tick();
    const behind = [handle.frame.isConnected, handle.guest.isConnected, getComputedStyle(handle.guest).visibility, Object.isNull(handle.guest.closest("[inert]"))];
    liveViews.hide(todo, slot);
    liveViews.show(plan, slot, false);
    TestBed.tick();

    expect(behind).toEqual([true, true, "hidden", false]);
    expect([handle.frame.parentElement, getComputedStyle(handle.guest).visibility, Object.isNull(handle.guest.closest("[inert]"))]).toEqual([pane, "visible", true]);
    expect(boxOf(handle.guest).slice(2)).toEqual([20, 12.5]);
    expect(bridge.webViewCalls.filter(t => !t.startsWith("open"))).toEqual(["attach notes 1 7"]);
  });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes)
      for (const isDocked of [false, true])
        it(`keeps a controlled view painted under the tab shown over it, which covers it with its ${isDocked ? "docked" : "document"} card's background in the ${theme.id} theme in ${mode} mode, and hides it again when control ends`, async () => {
          AppearanceFixture.apply(theme, mode);
          const grid = document.createElement("div");
          Object.assign(grid.style, { position: "fixed", left: "1.5rem", top: "2rem", width: "20rem", height: "12.5rem", display: "grid",
            gridTemplateRows: "auto minmax(0, 1fr)", gridTemplateColumns: "minmax(0, 1fr)" });
          document.body.append(grid);
          const handle = await openAsync();
          const behind = liveViews.show(plan, grid, isDocked).element;
          const pane = document.createElement("div");
          Object.assign(pane.style, { position: "relative", flex: "1" });
          behind.append(pane);
          handle.mount(pane);
          handle.show();

          control(handle, true);
          liveViews.hide(plan, grid);
          const front = liveViews.show(todo, grid, isDocked).element;
          TestBed.tick();
          const painted = [getComputedStyle(handle.guest).visibility, getComputedStyle(behind).visibility, getComputedStyle(behind).opacity, getComputedStyle(behind).zIndex,
            getComputedStyle(behind).pointerEvents, getComputedStyle(handle.guest).pointerEvents];
          const cover = [getComputedStyle(front).backgroundColor, getComputedStyle(front).opacity, getComputedStyle(front).zIndex];
          const frame = boxOf(handle.frame);
          const [left = 0, top = 0, width = 0, height = 0] = frame;
          const boxes = [boxOf(pane), boxOf(behind), boxOf(front)];
          control(handle, false);
          const ended = [getComputedStyle(handle.guest).visibility, getComputedStyle(behind).opacity, getComputedStyle(front).backgroundColor, getComputedStyle(front).zIndex];
          grid.remove();

          expect(painted).toEqual(["visible", "visible", "1", "0", "none", "none"]);
          expect(cover).toEqual([AppearanceFixture.readColor(theme, mode, isDocked ? "window" : "panel"), "1", "1"]);
          expect(frame).toEqual(boxes[0]);
          expect([boxes[1], boxes[2]]).toEqual([[1.5, 2, 20, 12.5], [1.5, 2, 20, 12.5]]);
          expect([left >= 1.5, top >= 2, left + width <= 21.5, top + height <= 14.5, width > 0, height > 0]).toEqual([true, true, true, true, true, true]);
          expect(ended).toEqual(["hidden", "0", "rgba(0, 0, 0, 0)", "auto"]);
        });

  it("keeps a controlled view under the view of its pane that shows, paints a tab's content while any of its views is controlled, and ends control as each view closes", async () => {
    const first = await openAsync();
    const second = await openAsync();
    const other = await service.openAsync("notes", pane, todo, "workspace-1", null, new WebViewDownloadRules(), new WebViewHistoryRules(), TestBed.inject(Injector));
    first.mount(host);
    second.mount(host);
    first.show();
    control(other, true);

    control(second, true);
    const under = [getComputedStyle(second.guest).visibility, second.frame.style.zIndex, getComputedStyle(second.guest).pointerEvents, getComputedStyle(first.guest).visibility,
      first.frame.style.zIndex, getComputedStyle(first.guest).pointerEvents];
    const boxes = [boxOf(first.frame), boxOf(second.frame)];
    const marks = [first, second].map(t => t.frame.classList.contains("nol-web-view-behind"));
    control(first, true);
    control(first, true);
    const shown = [first.frame.style.zIndex, getComputedStyle(first.guest).pointerEvents];
    liveViews.hide(plan, slot);
    const front = liveViews.show(todo, slot, false).element;
    const behind = liveViews.show(plan, document.createElement("div"), false).element;
    liveViews.hide(plan, behind.parentElement ?? slot);
    const classes = (): boolean[] => [behind.classList.contains("nol-tab-content-painted"), front.classList.contains("nol-tab-content-covering")];
    const moved = classes();
    liveViews.show(plan, slot, false);
    liveViews.hide(plan, slot);
    const painted = classes();
    second.close();
    const oneLeft = classes();
    first.close();
    const none = classes();
    other.close();
    control(other, false);

    expect(under).toEqual(["visible", "-1", "none", "visible", String.empty, "auto"]);
    expect(boxes).toEqual([[1.5, 2, 20, 12.5], [1.5, 2, 20, 12.5]]);
    expect(shown).toEqual([String.empty, "auto"]);
    expect([moved, painted, oneLeft, none]).toEqual([[true, false], [true, true], [true, true], [false, false]]);
    expect([other.isClosed, other.isControlled]).toEqual([true, true]);
    expect(marks).toEqual([false, true]);
  });

  it("binds the view's page each time its element attaches, and closes a view the main process won't bind", async () => {
    const handle = await openAsync();
    const failure = new Error("attach");

    handle.mount(host);
    attach(handle, 7);
    await vi.waitFor(() => expect(bridge.webViewCalls.filter(t => !t.startsWith("open"))).toEqual(["attach notes 1 7"]));
    attach(handle, 9);
    await vi.waitFor(() => expect(bridge.webViewCalls.filter(t => !t.startsWith("open"))).toEqual(["attach notes 1 7", "attach notes 1 9"]));
    bridge.webViewAttached = Promise.reject(failure);
    attach(handle, 10);
    await vi.waitFor(() => expect(errors).toEqual([failure]));
    const afterFailure = handle.isClosed;
    bridge.webViewAttached = Promise.resolve(null);
    attach(handle, 11);
    await vi.waitFor(() => expect(handle.isClosed).toBe(true));
    attach(handle, 12);
    await Promise.resolve();

    expect(afterFailure).toBe(false);
    expect([host.childElementCount, handle.frame.isConnected]).toEqual([0, false]);
    expect(bridge.webViewCalls.filter(t => !t.startsWith("open"))).toEqual(["attach notes 1 7", "attach notes 1 9", "attach notes 1 10", "attach notes 1 11", "close notes 1 keeping its session"]);
  });

  it.each(["pointerup", "pointercancel", "lostpointercapture"])("lets a press on a part's edge pass over every view until %s, and no other press or button", async end => {
    const handle = await openAsync();
    handle.mount(host);
    const edge = document.createElement("div");
    edge.setAttribute("role", "separator");
    edge.tabIndex = 0;
    const line = document.createElement("span");
    edge.append(line);
    document.body.append(edge);
    const seen: string[] = [];
    for (const [target, type, button] of [[document.body, "pointerdown", 0], [line, "pointerdown", 2], [line, "pointerdown", 0], [line, "pointermove", 0], [line, end, 0]] as const) {
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button, buttons: 1 }));
      seen.push(getComputedStyle(handle.guest).pointerEvents);
    }
    edge.remove();

    expect(seen).toEqual(["auto", "auto", "none", "none", "auto"]);
  });

  it("lets a tab drag pass over every view and gives the views the pointer back when it ends", async () => {
    const first = await openAsync();
    first.mount(host);
    first.show();
    const drag = TestBed.inject(TabDragService);
    const pointers = (handles: readonly WebViewHandle[]): string[] => handles.map(t => getComputedStyle(t.guest).pointerEvents);
    const event = new PointerEvent("pointerdown", { pointerId: 1, button: 0, clientX: 10, clientY: 10, bubbles: true });
    const before = pointers([first]);

    slot.addEventListener("pointerdown", () => drag.begin(plan, event), { once: true });
    slot.dispatchEvent(event);
    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: 200, clientY: 200 }));
    TestBed.tick();
    const second = await openAsync();
    second.mount(host);
    const during = pointers([first, second]);
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, button: 0, clientX: 200, clientY: 200 }));
    TestBed.tick();

    expect(before).toEqual(["auto"]);
    expect(during).toEqual(["none", "none"]);
    expect(pointers([first, second])).toEqual(["auto", "auto"]);
  });

  it("sends the person's own press the window caught on a view's element on to its page, each button going down and up at the page's point, but no synthetic press or a press on what the element holds", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const inner = document.createElement("span");
    inner.style.cssText = "display:block;width:10px;height:10px";
    handle.guest.append(inner);
    const box = handle.guest.getBoundingClientRect();
    const presses = (): unknown[] => bridge.webViewCalls.filter(t => t.startsWith("press notes 1 ")).map(t => JSON.parse(t.slice("press notes 1 ".length)));

    handle.guest.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0, clientX: box.left + 40, clientY: box.top + 50 }));
    handle.guest.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0, clientX: box.left + 40, clientY: box.top + 50 }));
    await userEvent.click(inner);
    const beforeTheirs = presses();
    await userEvent.keyboard("{Shift>}");
    await userEvent.click(handle.guest, { position: { x: 40, y: 50 } });
    await userEvent.keyboard("{/Shift}");

    const press = (kind: string): unknown => ({ kind, x: expect.closeTo(40, 0), y: expect.closeTo(50, 0), button: 0, count: 1, modifiers: ["shift"] });
    expect(beforeTheirs).toEqual([]);
    expect(presses()).toEqual([press("mouseDown"), press("mouseUp")]);
  });

  it("focuses a view's element afresh when the main process says a press it sent on left the keys' focus on the window, but not on a press alone or once focus is elsewhere", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    handle.guest.tabIndex = 0;
    await userEvent.click(handle.guest);
    const calls: string[] = [];
    const blur = handle.guest.blur.bind(handle.guest);
    const focus = handle.guest.focus.bind(handle.guest);
    vi.spyOn(handle.guest, "blur").mockImplementation(() => {
      calls.push("blur");
      blur();
    });
    vi.spyOn(handle.guest, "focus").mockImplementation(options => {
      calls.push("focus");
      focus(options);
    });

    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const afterPress = calls.splice(0);
    bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.Refocus });
    const refocused = calls.splice(0);
    const active = document.activeElement;
    const outside = document.createElement("button");
    document.body.append(outside);
    try {
      outside.focus();
      bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.Refocus });

      expect([afterPress, refocused, active === handle.guest]).toEqual([[], ["blur", "focus"], true]);
      expect([calls, document.activeElement]).toEqual([[], outside]);
    }
    finally {
      outside.remove();
    }
  });

  it("connects a view's element anew in its place when the main process asks for it, and gives it the keyboard it had once the new page took it, unless the person went elsewhere", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const { guest, frame } = handle;
    guest.tabIndex = 0;
    const behind = document.createElement("div");
    frame.append(behind);
    const outside = document.createElement("button");
    document.body.append(outside);
    const removed: Node[] = [];
    const watch = new MutationObserver(records => removed.push(...records.flatMap(t => [...t.removedNodes])));
    watch.observe(frame, { childList: true });
    const renew = (): void => bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.Renew });
    const connect = (): void => {
      guest.dispatchEvent(new Event("did-attach"));
    };
    try {
      outside.focus();
      renew();
      const typing = [document.activeElement === outside];
      connect();
      typing.push(document.activeElement === outside);
      guest.focus();
      renew();
      const kept = [document.activeElement === guest];
      guest.blur();
      connect();
      kept.push(document.activeElement === guest);
      guest.blur();
      connect();
      kept.push(document.activeElement === guest);
      guest.focus();
      renew();
      outside.focus();
      connect();
      await Promise.resolve();

      expect(typing).toEqual([true, true]);
      expect(kept).toEqual([true, true, false]);
      expect(document.activeElement).toBe(outside);
      expect(removed).toEqual([guest, guest, guest]);
      expect([...frame.children].filter(t => t === guest || t === behind)).toEqual([guest, behind]);
    }
    finally {
      watch.disconnect();
      outside.remove();
    }
  });

  it("sends a page no release of a press the window didn't send it, as one that starts on the window, or one after a press on the view the page dragged away", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const outside = document.createElement("div");
    outside.style.cssText = "position:fixed;right:0;bottom:0;width:2rem;height:2rem";
    document.body.append(outside);
    const presses = (): unknown[] => bridge.webViewCalls.filter(t => t.startsWith("press notes 1 ")).map(t => JSON.parse(t.slice("press notes 1 ".length)));
    const down = expect.objectContaining({ kind: "mouseDown" });

    await userEvent.dragAndDrop(outside, handle.guest);
    const fromWindow = presses();
    await userEvent.dragAndDrop(handle.guest, outside);
    const draggedAway = presses();
    await userEvent.dragAndDrop(outside, handle.guest);
    outside.remove();

    expect([fromWindow, draggedAway]).toEqual([[], [down]]);
    expect(presses()).toEqual([down]);
  });

  it("sends a page the moves and the release of a press the layer above it passed on, also outside the view, and those of no other press", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const outside = document.createElement("div");
    outside.style.cssText = "position:fixed;right:0;bottom:0;width:2rem;height:2rem";
    document.body.append(outside);
    const presses = (): unknown[] => bridge.webViewCalls.filter(t => t.startsWith("press notes 1 ")).map(t => JSON.parse(t.slice("press notes 1 ".length)));
    const box = handle.guest.getBoundingClientRect();
    const target = outside.getBoundingClientRect();
    const passes = TestBed.inject(LayerPressService);
    const dragAsync = (): Promise<void> => userEvent.dragAndDrop(handle.guest, outside, { sourcePosition: { x: 40, y: 50 }, targetPosition: { x: 8, y: 8 } });
    const at = (kind: string, x: number, y: number): unknown => expect.objectContaining({ kind, x: expect.closeTo(x, 0), y: expect.closeTo(y, 0), button: 0, count: 1, modifiers: [] });

    passes.note(0, new DOMPointReadOnly(box.left + 40, box.top + 50));
    await dragAsync();
    const passed = presses();
    await userEvent.hover(handle.guest);
    const afterEnd = presses().length;
    passes.note(0, new DOMPointReadOnly(box.left + 80, box.top + 50));
    await dragAsync();
    outside.remove();

    const end = [target.left + 8 - box.left, target.top + 8 - box.top] as const;
    expect(passed[0]).toEqual(at("mouseDown", 40, 50));
    expect(passed.at(-2)).toEqual(at("mouseMove", ...end));
    for (const press of [passed[0], passed.at(-2)])
      expect(press).toEqual(expect.objectContaining({ globalX: expect.any(Number), globalY: expect.any(Number) }));
    expect(passed.at(-1)).toEqual(at("mouseUp", ...end));
    expect(afterEnd).toBe(passed.length);
    expect(presses().slice(passed.length)).toEqual([at("mouseDown", 40, 50)]);
    expect(presses().at(-1)).not.toHaveProperty("globalX");
  });

  it("sends no page a move of a press the layer passed to the window itself, nor a move the window made up", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const outside = document.createElement("div");
    outside.style.cssText = "position:fixed;right:0;bottom:0;width:2rem;height:2rem";
    document.body.append(outside);
    const box = handle.guest.getBoundingClientRect();
    const target = outside.getBoundingClientRect();
    const [x, y] = [Math.round(box.left) + 40, Math.round(box.top) + 50];
    const [outX, outY] = [Math.round(target.left) + 8, Math.round(target.top) + 8];
    const passes = TestBed.inject(LayerPressService);
    const presses = (): number => bridge.webViewCalls.filter(t => t.startsWith("press notes 1 ")).length;

    passes.note(0, new DOMPointReadOnly(outX, outY));
    await PointerFixture.sendAsync("mousePressed", outX, outY, "left", 1);
    await PointerFixture.sendAsync("mouseMoved", x, y, "none", 1);
    await PointerFixture.sendAsync("mouseReleased", x, y, "left", 0);
    const ofWindow = presses();
    passes.note(0, new DOMPointReadOnly(x, y));
    await PointerFixture.sendAsync("mousePressed", x, y, "left", 1);
    const before = presses();
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: x + 10, clientY: y, buttons: 1 }));
    const after = presses();
    await PointerFixture.sendAsync("mouseReleased", x, y, "left", 0);
    outside.remove();

    expect([ofWindow, before > 0, after - before]).toEqual([0, true, 0]);
  });

  it("keeps each button's passed press its own, so a second button takes neither the first one's moves nor its release outside the view", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const outside = document.createElement("div");
    outside.style.cssText = "position:fixed;right:0;bottom:0;width:2rem;height:2rem";
    document.body.append(outside);
    const box = handle.guest.getBoundingClientRect();
    const target = outside.getBoundingClientRect();
    const [x, y] = [Math.round(box.left) + 40, Math.round(box.top) + 50];
    const [endX, endY] = [Math.round(target.left) + 8, Math.round(target.top) + 8];
    const passes = TestBed.inject(LayerPressService);

    passes.note(0, new DOMPointReadOnly(x, y));
    passes.note(2, new DOMPointReadOnly(x, y));
    await PointerFixture.sendAsync("mousePressed", x, y, "left", 1);
    await PointerFixture.sendAsync("mousePressed", x, y, "right", 3);
    await PointerFixture.sendAsync("mouseMoved", endX, endY, "none", 3);
    await PointerFixture.sendAsync("mouseReleased", endX, endY, "right", 1);
    await PointerFixture.sendAsync("mouseMoved", endX + 4, endY, "none", 1);
    await PointerFixture.sendAsync("mouseReleased", endX + 4, endY, "left", 0);
    outside.remove();

    const presses = bridge.webViewCalls.filter(t => t.startsWith("press notes 1 ")).map(t => JSON.parse(t.slice("press notes 1 ".length)) as { kind: string; button: number }).map(t => `${t.kind} ${t.button}`);
    expect(presses.filter((t, index) => t !== presses[index - 1])).toEqual(["mouseDown 0", "mouseDown 2", "mouseMove 2", "mouseUp 2", "mouseMove 0", "mouseUp 0"]);
  });

  it("changes what a view does with its downloads, and rejects once the view is closed or the main process no longer knows it", async () => {
    const handle = await openAsync();
    const setAsync = (): Promise<unknown> => handle.setDownloadsAsync(WebViewDownloads.Ask).catch((error: unknown) => error);

    const set = await setAsync();
    bridge.isDownloadsSet = false;
    const unknown = await setAsync();
    handle.close();
    const closed = await setAsync();

    expect([Object.isUndefined(set), unknown instanceof WebViewClosedException, closed instanceof WebViewClosedException]).toEqual([true, true, true]);
    expect(bridge.webViewCalls.filter(t => t.startsWith("set-downloads"))).toEqual(["set-downloads notes 1 Ask", "set-downloads notes 1 Ask"]);
  });

  it("asks the main process to put a view that isn't shown to sleep, and rejects once the view is closed or the main process no longer knows it", async () => {
    const handle = await openAsync();
    const sleepAsync = (): Promise<unknown> => handle.sleepAsync().catch((error: unknown) => error);

    const asleep = await sleepAsync();
    handle.isShown = true;
    const shown = await sleepAsync();
    handle.isShown = false;
    bridge.webViewSleep = Promise.resolve(null);
    const unknown = await sleepAsync();
    handle.close();
    const closed = await sleepAsync();

    expect([asleep, shown, unknown instanceof WebViewClosedException, closed instanceof WebViewClosedException]).toEqual(["Asleep", "Shown", true, true]);
    expect(bridge.webViewCalls.filter(t => t.startsWith("sleep"))).toEqual(["sleep notes 1 false", "sleep notes 1 false"]);
  });

  it("tells the main process whether a view's tab is the selected one, also while its module hides the view", async () => {
    await openAsync();
    TestBed.tick();
    const opened = [...bridge.webViewsSelected];

    liveViews.hide(plan, slot);
    TestBed.tick();
    liveViews.show(plan, slot, false);
    TestBed.tick();

    expect([opened, bridge.webViewsSelected, bridge.webViewsShown]).toEqual([["notes 1 true"], ["notes 1 true", "notes 1 false", "notes 1 true"], []]);
  });

  it("tells the main process each time a view starts or stops showing, once", async () => {
    const handle = await openAsync();
    handle.mount(host);

    handle.show();
    handle.show();
    const shown = [...bridge.webViewsShown];
    handle.hide();
    handle.hide();

    expect([shown, bridge.webViewsShown]).toEqual([["notes 1 true"], ["notes 1 true", "notes 1 false"]]);
  });

  it("finds why a view would stay awake, or that nothing speaks against its sleep, without putting it to sleep", async () => {
    const handle = await openAsync();
    const findAsync = (): Promise<unknown> => handle.findAwakeReasonAsync().catch((error: unknown) => error);

    const none = await findAsync();
    bridge.webViewSleep = Promise.resolve("TypedText");
    const typed = await findAsync();
    handle.isShown = true;
    const shown = await findAsync();
    const isOpen = !handle.isClosed;
    handle.close();
    const closed = await findAsync();

    expect([none, typed, shown, isOpen, closed instanceof WebViewClosedException]).toEqual([null, "TypedText", "Shown", true, true]);
    expect(bridge.webViewCalls.filter(t => t.startsWith("sleep"))).toEqual(["sleep notes 1 true", "sleep notes 1 true"]);
  });

  it("answers a site's question for a name and password, but none once the view is closed", async () => {
    const handle = await openAsync();

    const taken = await handle.answerSignInAsync("3", "ada", "word");
    handle.close();
    const closed = await handle.answerSignInAsync("4", null, null);

    expect([taken, closed]).toEqual([true, false]);
    expect(bridge.webViewCalls.filter(t => t.startsWith("sign-in"))).toEqual(["sign-in notes 1 3 ada word"]);
  });

  it("answers a link's question without taking the focus, but none once the view is closed", async () => {
    const handle = await openAsync();
    const focus = vi.spyOn(handle.guest, "focus");

    const taken = await handle.answerAppLinkAsync("3", true);
    handle.close();
    const closed = await handle.answerAppLinkAsync("4", true);

    expect([taken, closed]).toEqual([true, false]);
    expect(focus).not.toHaveBeenCalled();
    expect(bridge.webViewCalls.filter(t => t.startsWith("app-link"))).toEqual(["app-link notes 1 3 true"]);
  });

  it("mutes the view and lets it be heard again, but not once it is closed", async () => {
    const handle = await openAsync();

    const taken = [await handle.setMutedAsync(true), await handle.setMutedAsync(false)];
    handle.close();
    taken.push(await handle.setMutedAsync(true));

    expect(taken).toEqual([true, true, false]);
    expect(bridge.webViewCalls.filter(t => t.startsWith("mute"))).toEqual(["mute notes 1 true", "mute notes 1 false"]);
  });

  it("opens a page whose certificate isn't trusted, but none once the view is closed", async () => {
    const handle = await openAsync();

    const taken = await handle.openUntrustedAsync("3");
    handle.close();
    const closed = await handle.openUntrustedAsync("4");

    expect([taken, closed]).toEqual([true, false]);
    expect(bridge.webViewCalls.filter(t => t.startsWith("untrusted"))).toEqual(["untrusted notes 1 3"]);
  });

  it("answers a page's question, but none once the view is closed or the question is gone", async () => {
    const handle = await openAsync();

    const focus = vi.spyOn(handle.guest, "focus");
    const taken = await handle.answerPermissionAsync("3", WebViewPermissionAnswer.Block);
    expect(focus).not.toHaveBeenCalled();
    bridge.isPermissionTaken = false;
    const gone = await handle.answerPermissionAsync("3", WebViewPermissionAnswer.Allow);
    expect(focus).toHaveBeenCalledTimes(1);
    await handle.answerPermissionAsync("3", WebViewPermissionAnswer.AllowOnce);
    expect(focus).toHaveBeenCalledTimes(2);
    bridge.isPermissionTaken = true;
    handle.close();
    const closed = await handle.answerPermissionAsync("4", WebViewPermissionAnswer.Allow);

    expect([taken, gone, closed]).toEqual([true, false, false]);
    expect(bridge.webViewCalls.filter(t => t.startsWith("permission"))).toEqual(["permission notes 1 3 Block", "permission notes 1 3 Allow", "permission notes 1 3 AllowOnce"]);
  });

  it("answers a page's security key request, but none once the view is closed", async () => {
    const handle = await openAsync();

    const answers = [await handle.answerSecurityKeyAsync("3", null), await handle.answerSecurityKeyAsync("3", "AQID")];
    handle.close();
    answers.push(await handle.answerSecurityKeyAsync("4", null));

    expect(answers).toEqual([true, true, false]);
    expect(bridge.webViewCalls.filter(t => t.startsWith("security-key"))).toEqual(["security-key notes 1 3 null", "security-key notes 1 3 AQID"]);
  });

  it("asks for a saved page in this view only while it is open", async () => {
    const handle = await openAsync();
    const file = { address: "file:///Picked.html", instance: crypto.randomUUID() };
    const choose = vi.spyOn(bridge, "chooseBrowserFile").mockResolvedValueOnce(file);

    expect(await handle.chooseBrowserFileAsync()).toEqual(file);
    handle.close();
    expect(await handle.chooseBrowserFileAsync()).toBeNull();
    expect(choose.mock.calls).toEqual([["notes", "1"]]);
  });

  it("answers a view's moves, and rejects them once the view is closed or the main process no longer knows it", async () => {
    const handle = await openAsync();

    bridge.webViewAnswer = { kind: "Refused", origin: "https://example.net" };
    const refused = await handle.navigateAsync("https://example.net/");
    bridge.webViewAnswer = { kind: "NoHistory" };
    const moves = await Promise.all([handle.goBackAsync(), handle.goForwardAsync(), handle.reloadAsync(), handle.stopAsync()]);
    bridge.webViewAnswer = null;
    const unknown = await handle.reloadAsync().catch((error: unknown) => error);
    handle.close();
    handle.close();
    const closed = await Promise.all([handle.navigateAsync("https://example.com/"), handle.goBackAsync()].map(t => t.catch((error: unknown) => error)));

    expect([refused.kind, refused.origin]).toEqual([WebViewNavigationKind.Refused, "https://example.net"]);
    expect(moves.map(t => t.kind)).toEqual(Array.from({ length: 4 }, () => WebViewNavigationKind.NoHistory));
    expect([unknown, ...closed].map(t => t instanceof WebViewClosedException)).toEqual([true, true, true]);
    expect(bridge.webViewCalls.filter(t => !t.startsWith("open"))).toEqual([
      "navigate notes 1 https://example.net/", "act notes 1 Back", "act notes 1 Forward", "act notes 1 Reload", "act notes 1 Stop", "act notes 1 Reload", "close notes 1"
    ]);
  });

  it("follows its page in and out of full screen, tells the part, and has a page leave when the part asks, when its view hides and when it went full screen while hidden", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const heard: boolean[] = [];
    handle.subscribe(() => heard.push(handle.isFullScreen));
    bridge.webViewAnswer = { kind: "Started" };
    bridge.webViewCalls.length = 0;

    const before = handle.isFullScreen;
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "FullScreen", details: { isFullScreen: true, origin: "https://example.com" } });
    const shown = [...bridge.webViewCalls];
    await handle.leaveFullScreenAsync();
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "FullScreen", details: { isFullScreen: false, origin: "https://example.com" } });
    const asked = bridge.webViewCalls.splice(0);
    handle.hide();
    const hidden = [...bridge.webViewCalls];
    handle.show();
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "FullScreen", details: { isFullScreen: true, origin: "https://example.com" } });
    handle.hide();
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "FullScreen", details: { isFullScreen: false, origin: "https://example.com" } });
    const left = bridge.webViewCalls.splice(0);
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "FullScreen", details: { isFullScreen: true, origin: "https://example.com" } });

    expect(before).toBe(false);
    expect(heard).toEqual([true, false, true, false, true]);
    expect([shown, asked, hidden, left, bridge.webViewCalls]).toEqual([[], ["act notes 1 LeaveFullScreen"], [], ["act notes 1 LeaveFullScreen"], ["act notes 1 LeaveFullScreen"]]);
    expect(errors).toEqual([]);
  });

  it("names the page in full screen by its site until it leaves, and ends the window's own part of it when the page leaves or its view closes first", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const exits = vi.spyOn(document, "exitFullscreen").mockRejectedValue(new TypeError("Not full screen."));
    const element = vi.spyOn(document, "fullscreenElement", "get").mockReturnValue(null);
    const enter = (origin: string | null): void => bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "FullScreen", details: { isFullScreen: true, origin } });
    const leave = (): void => bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "FullScreen", details: { isFullScreen: false, origin: null } });

    const pages = [service.fullScreenPage()];
    enter("https://video.example.com:8443");
    pages.push(service.fullScreenPage());
    const lifted = [handle.frame.popover];
    leave();
    pages.push(service.fullScreenPage());
    const counts = [exits.mock.calls.length];
    element.mockReturnValue(handle.guest);
    enter(null);
    pages.push(service.fullScreenPage());
    lifted.push(handle.frame.popover);
    leave();
    leave();
    counts.push(exits.mock.calls.length);
    enter(null);
    handle.close();
    pages.push(service.fullScreenPage());
    counts.push(exits.mock.calls.length);

    expect(pages.map(t => t?.site ?? null)).toEqual([null, "video.example.com:8443", null, "This page", null]);
    expect(pages[1]?.view).toBe("1");
    expect(lifted).toEqual(["manual", null]);
    expect(counts).toEqual([0, 1, 2]);
    expect(handle.isFullScreen).toBe(false);
    expect(errors).toEqual([]);
  });

  it("covers the whole window with the page in full screen, over everything else in it, and puts its view back where it was as it leaves", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const read = (): readonly unknown[] => {
      const box = handle.frame.getBoundingClientRect();
      return [box.left, box.top, box.width, box.height, document.elementFromPoint(innerWidth - 2, innerHeight - 2) === handle.guest];
    };
    const full = (isFullScreen: boolean): void => bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "FullScreen", details: { isFullScreen, origin: null } });
    const styled = handle.frame.getAttribute("style");
    const before = read();

    full(true);
    const covering = read();
    full(false);

    expect(covering).toEqual([0, 0, innerWidth, innerHeight, true]);
    expect(read()).toEqual(before);
    expect([handle.frame.popover, handle.frame.style.position, styled?.includes("absolute")]).toEqual([null, "absolute", true]);
  });

  it("puts a covering view back where it was once another view's page covers the window, so neither covers it after both have left", async () => {
    const first = await openAsync();
    const second = await service.openAsync("notes", new WebViewPane(QualifiedName.parse("notes.note"), "other"), plan, "workspace-1", null, new WebViewDownloadRules(), new WebViewHistoryRules(), TestBed.inject(Injector));
    for (const handle of [first, second]) {
      handle.mount(host);
      handle.show();
    }
    const read = (): readonly unknown[] => [first, second].map(t => [t.frame.popover, t.frame.style.position, boxOf(t.frame)]);
    const full = (handle: WebViewHandle, isFullScreen: boolean): void => bridge.publishWebViewEvent({ module: "notes", view: handle.id, kind: "FullScreen", details: { isFullScreen, origin: null } });
    const before = read();
    const covering: unknown[] = [];

    full(first, true);
    covering.push([first.frame.popover, second.frame.popover, service.fullScreenPage()?.view]);
    full(second, true);
    covering.push([first.frame.popover, second.frame.popover, service.fullScreenPage()?.view]);
    full(second, false);
    full(first, false);

    expect(covering).toEqual([["manual", null, first.id], [null, "manual", second.id]]);
    expect(read()).toEqual(before);
    expect(service.fullScreenPage()).toBeNull();
  });

  it("lays the page in full screen over the window when the document takes another view's page, which isn't let in, as its full-screen element", async () => {
    const first = await openAsync();
    const second = await service.openAsync("notes", new WebViewPane(QualifiedName.parse("notes.note"), "other"), plan, "workspace-1", null, new WebViewDownloadRules(), new WebViewHistoryRules(), TestBed.inject(Injector));
    for (const handle of [first, second]) {
      handle.mount(host);
      handle.show();
    }
    const element = vi.spyOn(document, "fullscreenElement", "get").mockReturnValue(null);
    vi.spyOn(document, "exitFullscreen").mockResolvedValue();
    const change = (full: Element | null): void => {
      element.mockReturnValue(full);
      document.dispatchEvent(new Event("fullscreenchange"));
    };
    const read = (): readonly unknown[] => [first.frame.popover, second.frame.popover, boxOf(first.frame), getComputedStyle(first.guest).visibility];
    const before = read();
    const covers = (): boolean => document.elementFromPoint(innerWidth - 2, innerHeight - 2) === first.guest;
    change(first.guest);
    bridge.publishWebViewEvent({ module: "notes", view: first.id, kind: "FullScreen", details: { isFullScreen: true, origin: null } });
    const own = first.frame.popover;

    change(second.guest);
    const covering = [first.frame.popover, second.frame.popover, covers(), getComputedStyle(second.guest).visibility];
    change(null);
    bridge.publishWebViewEvent({ module: "notes", view: first.id, kind: "FullScreen", details: { isFullScreen: false, origin: null } });

    expect(own).toBeNull();
    expect(covering).toEqual(["manual", null, true, "hidden"]);
    expect(read()).toEqual(before);
  });

  it("keeps a page in full screen unseen until the main process lets it in, whichever comes first, and shows its view again however it ends", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const element = vi.spyOn(document, "fullscreenElement", "get").mockReturnValue(null);
    vi.spyOn(document, "exitFullscreen").mockResolvedValue();
    const change = (isMarked: boolean): void => {
      element.mockReturnValue(isMarked ? handle.guest : null);
      document.dispatchEvent(new Event("fullscreenchange"));
    };
    const full = (isFullScreen: boolean): void => bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "FullScreen", details: { isFullScreen, origin: null } });
    const seen: string[] = [];
    const read = (): number => seen.push(getComputedStyle(handle.guest).visibility);

    read();
    change(true);
    read();
    change(false);
    read();
    change(true);
    full(true);
    read();
    full(false);
    change(false);
    read();
    full(true);
    change(true);
    read();
    full(false);
    change(false);
    change(true);
    read();
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "Crashed" });
    change(false);
    read();

    expect(seen).toEqual(["visible", "hidden", "visible", "visible", "visible", "visible", "hidden", "visible"]);
    expect(errors).toEqual([]);
  });

  it("hides the guest as soon as the host withdraws its grant even if the document stays in full screen", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const element = vi.spyOn(document, "fullscreenElement", "get").mockReturnValue(handle.guest);
    vi.spyOn(document, "exitFullscreen").mockResolvedValue();
    const full = (isFullScreen: boolean): void => bridge.publishWebViewEvent({ module: "notes", view: handle.id, kind: "FullScreen", details: { isFullScreen, origin: null } });

    full(true);
    expect(getComputedStyle(handle.guest).visibility).toBe("visible");
    full(false);
    expect(getComputedStyle(handle.guest).visibility).toBe("hidden");
    document.dispatchEvent(new Event("fullscreenchange"));
    expect(getComputedStyle(handle.guest).visibility).toBe("hidden");
    full(true);
    expect(getComputedStyle(handle.guest).visibility).toBe("visible");

    element.mockReturnValue(null);
    document.dispatchEvent(new Event("fullscreenchange"));
    full(false);
    expect(getComputedStyle(handle.guest).visibility).toBe("visible");
    element.mockReturnValue(handle.guest);
    document.dispatchEvent(new Event("fullscreenchange"));
    expect(getComputedStyle(handle.guest).visibility).toBe("hidden");
  });

  it("keeps a page in full screen unseen while its view is hidden, and leaves every other view as it is", async () => {
    const handle = await openAsync();
    handle.mount(host);
    const element = vi.spyOn(document, "fullscreenElement", "get").mockReturnValue(document.body);
    bridge.webViewAnswer = { kind: "Started" };

    document.dispatchEvent(new Event("fullscreenchange"));
    const ofAnother = handle.guest.style.visibility;
    element.mockReturnValue(handle.guest);
    document.dispatchEvent(new Event("fullscreenchange"));
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "FullScreen", details: { isFullScreen: true, origin: null } });

    expect([ofAnother, handle.guest.style.visibility, service.fullScreenPage()]).toEqual(["", "hidden", null]);
  });

  it("tells of the page in full screen again when the pointer reaches its top, and of no other", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const reach = (): void => bridge.publishWebViewInput({ module: "notes", view: "1", kind: WebViewInputKind.TopEdge });

    reach();
    const idle = service.fullScreenPage();
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "FullScreen", details: { isFullScreen: true, origin: "https://example.com" } });
    const entered = service.fullScreenPage();
    reach();
    const again = service.fullScreenPage();

    expect(idle).toBeNull();
    expect([again === entered, again?.view, again?.site]).toEqual([false, "1", "example.com"]);
  });

  it("reports a page that couldn't be asked to leave full screen as its view hid", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "FullScreen", details: { isFullScreen: true, origin: "https://example.com" } });
    bridge.webViewAnswer = { kind: "Vanished" };

    handle.hide();
    await vi.waitFor(() => expect(errors.length).toBe(1));

    expect(errors[0]).toBeInstanceOf(Error);
  });

  it("passes each view its own events, ignores other modules' and malformed ones, and forgets and removes a view the main process closed", async () => {
    const handle = await openAsync();
    handle.mount(host);
    const heard: WebViewEvent[] = [];
    const failure = new Error("listener");
    handle.subscribe(t => heard.push(t));
    const stop = handle.subscribe(() => {
      throw failure;
    });

    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "Crashed" });
    stop();
    bridge.publishWebViewEvent({ module: "notes", view: "9", kind: "Crashed" });
    bridge.publishWebViewEvent({ module: "files", view: "1", kind: "Crashed" });
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "Exploded" });
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "Closed" });
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "Crashed" });
    handle.close();

    expect(heard.map(t => `${t.module} ${t.view} ${t.kind}`)).toEqual(["notes 1 Crashed", "notes 1 Closed"]);
    expect(errors).toEqual([failure]);
    expect([handle.isClosed, host.childElementCount, bridge.webViewCalls.some(t => t.startsWith("close"))]).toEqual([true, 0, false]);
  });

  it("tells each of the module's listeners of its views' downloads, after the view closes too, past one that throws, until its release", async () => {
    const handle = await openAsync();
    const id = "7";
    const download = new WebViewDownload(id, "1", "https://example.com/report.pdf", "report.pdf", "/downloads/report.pdf", "application/pdf", 1024, 2048, true,
      WebViewDownloadState.Progressing);
    const event = { module: "notes", view: "1", kind: "Download", details: { download: download.toJson() } };
    const heard: string[] = [];
    const own: WebViewEvent[] = [];
    const failure = new Error("listener");
    handle.subscribe(t => own.push(t));
    const stopFailing = service.onDownload("notes", () => {
      throw failure;
    });
    const add = (): (() => void) => service.onDownload("notes", t => heard.push(`${t.id} ${t.state} ${t.received} of ${t.total}`));
    const stops = [add(), add()];
    service.onDownload("files", () => heard.push("files"));

    bridge.publishWebViewEvent(event);
    stopFailing();
    stops[0]?.();
    handle.close();
    bridge.publishWebViewEvent(event);
    stops[1]?.();
    bridge.publishWebViewEvent(event);
    bridge.publishWebViewEvent({ ...event, module: "tasks" });

    expect(heard).toEqual(["7 Progressing 1024 of 2048", "7 Progressing 1024 of 2048", "7 Progressing 1024 of 2048"]);
    expect([own.map(t => t.kind), errors]).toEqual([[WebViewEventKind.Download], [failure]]);
  });

  it("removes a view once when its own listener closes it on the main process's Closed event", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.subscribe(t => {
      if (t.kind === WebViewEventKind.Closed)
        handle.close();
    });

    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "Closed" });

    expect([handle.isClosed, host.childElementCount, bridge.webViewCalls.filter(t => t.startsWith("close")).length]).toEqual([true, 0, 1]);
  });

  it("closes a view whose pane closed while the main process opened it", async () => {
    const opening = openAsync();
    TestBed.inject(LayoutService).close(plan);
    const refused = await opening.catch((error: unknown) => error);

    expect(refused).toBeInstanceOf(WebViewNotOpenedException);
    expect(bridge.webViewCalls).toEqual(["open notes {\"name\":\"notes.note\",\"instance\":\"plan\"} workspace-1", "close notes 1"]);
  });

  it("zooms a view and finds in it, rejecting a factor that isn't one and every call once the view is closed or the main process no longer knows it", async () => {
    const handle = await openAsync();

    bridge.webViewZoom = 1.1;
    const factors = await Promise.all([handle.getZoomAsync(), handle.setZoomAsync(1.1), handle.zoomInAsync(), handle.zoomOutAsync()]);
    const invalid = await Promise.all([Number.NaN, 0, -1, Number.POSITIVE_INFINITY].map(t => handle.setZoomAsync(t).catch((error: unknown) => error)));
    bridge.webViewFound = Promise.resolve({ matches: 3, active: 1 });
    const found = await Promise.all([handle.findAsync("plan"), handle.findAsync("Plan", { matchCase: true }), handle.findNextAsync(), handle.findPreviousAsync()]);
    handle.endFind();
    bridge.webViewZoom = null;
    bridge.webViewFound = Promise.resolve(null);
    const unknown = await Promise.all([handle.getZoomAsync().catch((error: unknown) => error), handle.findNextAsync().catch((error: unknown) => error)]);
    const failure = new Error("find");
    bridge.webViewFound = Promise.reject(failure);
    handle.endFind();
    await Promise.resolve();
    handle.close();
    const closed = await Promise.all([handle.zoomInAsync(), handle.findAsync("plan")].map(t => t.catch((error: unknown) => error)));
    handle.endFind();

    expect(factors).toEqual([1.1, 1.1, 1.1, 1.1]);
    expect(invalid.map(t => t instanceof ArgumentException ? t.parameterName : t)).toEqual(["factor", "factor", "factor", "factor"]);
    expect(found).toEqual(Array.from({ length: 4 }, () => ({ matches: 3, active: 1, isTimedOut: false, isEnded: false })));
    expect([...unknown, ...closed].map(t => t instanceof WebViewClosedException)).toEqual([true, true, true, true]);
    expect(errors).toEqual([failure]);
    expect(bridge.webViewCalls.filter(t => !t.startsWith("open"))).toEqual([
      "zoom notes 1 null", "zoom notes 1 1.1", "zoom notes 1 in", "zoom notes 1 out",
      "find notes 1 {\"text\":\"plan\",\"matchCase\":false}", "find notes 1 {\"text\":\"Plan\",\"matchCase\":true}", "find notes 1 \"next\"", "find notes 1 \"previous\"",
      "find notes 1 {\"text\":\"\",\"matchCase\":false}", "zoom notes 1 null", "find notes 1 \"next\"", "find notes 1 {\"text\":\"\",\"matchCase\":false}", "close notes 1"
    ]);
  });

  it("does nothing more for a closed view", async () => {
    const handle = await openAsync();

    handle.close();
    handle.mount(host);
    handle.show();
    handle.hide();

    expect([host.childElementCount, bridge.webViewCalls]).toEqual([0, ["open notes {\"name\":\"notes.note\",\"instance\":\"plan\"} workspace-1", "close notes 1"]]);
  });

  it("closes its views when the window goes, keeping their sessions", async () => {
    const handle = await openAsync();

    handle.mount(host);
    handle.show();
    TestBed.resetTestingModule();

    expect(bridge.webViewCalls.filter(t => !t.startsWith("open"))).toEqual(["close notes 1 keeping its session"]);
    expect([handle.isClosed, host.childElementCount]).toEqual([true, 0]);
  });

  it("asks the main process to keep a view's session under the key it opens with, and to drop it when the view or its pane closes", async () => {
    const first = await service.openAsync("notes", pane, plan, "workspace-1", null, new WebViewDownloadRules(), new WebViewHistoryRules("tab-1", true, "7", false, true), TestBed.inject(Injector));
    first.close();
    await service.openAsync("notes", pane, plan, "workspace-1", null, new WebViewDownloadRules(), new WebViewHistoryRules("tab-2"), TestBed.inject(Injector));
    TestBed.inject(LayoutService).close(plan);
    liveViews.hide(plan, slot);
    TestBed.tick();

    expect(bridge.webViewCalls).toEqual([
      "open notes {\"name\":\"notes.note\",\"instance\":\"plan\"} workspace-1 history tab-1 true 7 false true", "close notes 1",
      "open notes {\"name\":\"notes.note\",\"instance\":\"plan\"} workspace-1 history tab-2 false  false false", "close notes 2"
    ]);
  });

  it("tells the look for the developer tools and lets the person inspect only a view opened with them, and follows whether they are open", async () => {
    await openAsync();
    const before = bridge.developerToolsLooks.length;
    const handle = await service.openAsync("notes", pane, plan, "workspace-1", null, new WebViewDownloadRules(), new WebViewHistoryRules(), TestBed.inject(Injector), true);
    const heard: boolean[] = [];
    handle.subscribe(() => heard.push(handle.hasDeveloperTools));

    for (const isOpen of [true, false])
      bridge.publishWebViewEvent({ module: "notes", view: handle.id, kind: "DeveloperTools", details: { isOpen } });

    expect([before, bridge.developerToolsLooks.length]).toEqual([0, 1]);
    expect(bridge.webViewCalls).toEqual([
      "open notes {\"name\":\"notes.note\",\"instance\":\"plan\"} workspace-1", "open notes {\"name\":\"notes.note\",\"instance\":\"plan\"} workspace-1 with developer tools"
    ]);
    expect(heard).toEqual([true, false]);
  });

  it("chooses a view's tab when the person asks its page back from the small video window, and leaves the tabs alone otherwise", async () => {
    const layout = TestBed.inject(LayoutService);
    const handle = await openAsync();
    const heard: unknown[] = [];
    handle.subscribe(t => heard.push(t.details));
    layout.activate(todo);
    TestBed.tick();
    const activate = vi.spyOn(layout, "activate");

    for (const [isOpen, isAskedBack] of [[true, false], [false, false], [false, true]])
      bridge.publishWebViewEvent({ module: "notes", view: handle.id, kind: "PictureInPicture", details: { isOpen, isAskedBack } });
    const chosen = activate.mock.calls.map(([tab]) => tab.key);
    handle.mount(host);
    handle.show();
    TestBed.tick();
    bridge.publishWebViewEvent({ module: "notes", view: handle.id, kind: "PictureInPicture", details: { isOpen: false, isAskedBack: true } });

    expect(chosen).toEqual([plan.key]);
    expect(activate).toHaveBeenCalledTimes(1);
    expect(heard).toHaveLength(4);
  });

  it("finds everything a tab's views would lose in a move, and takes no input and keeps their sessions while the tab leaves the window", async () => {
    const [first, second] = [await openAsync(), await openAsync()];
    const safe = await service.findMoveLossesAsync(plan);
    vi.spyOn(bridge, "readWebViewMoveLosses").mockImplementation((_module, view) => Promise.resolve(view === first.id ? ["Sending", "TypedText"] : ["TypedText", "UnsavedPdf"]));
    const losses = [safe, await service.findMoveLossesAsync(plan), await service.findMoveLossesAsync(todo)];
    bridge.webViewCalls.length = 0;
    const inert: boolean[][] = [];
    const noteInert = (): unknown => inert.push([first.frame.inert, second.frame.inert]);
    noteInert();
    service.setLeaving(plan, true);
    noteInert();
    first.close();
    service.setLeaving(plan, false);
    noteInert();
    service.withdrawOf(todo);
    service.withdrawOf(plan);
    (await openAsync()).close();

    expect(losses).toEqual([[], ["Sending", "TypedText", "UnsavedPdf"], []]);
    expect(inert).toEqual([[false, false], [true, true], [true, false]]);
    expect(bridge.webViewCalls.filter(t => t.startsWith("close"))).toEqual([`close notes ${first.id} keeping its session`, `close notes ${second.id} keeping its session`, expect.stringMatching(/^close notes \S+$/)]);
  });

  it("keeps a view's session when its part lets go of it", async () => {
    const handle = await openAsync();

    handle.withdraw();

    expect([handle.isClosed, bridge.webViewCalls.at(-1)]).toEqual([true, "close notes 1 keeping its session"]);
  });

  it("tells the main process the open panes once the saved layout is read, and again only when one opens or closes", () => {
    const layout = TestBed.inject(LayoutService);
    const first = bridge.webViewPanes.splice(0);

    layout.activate(todo);
    TestBed.tick();
    const activated = bridge.webViewPanes.length;
    layout.close(todo);
    TestBed.tick();

    expect([first.length, activated, bridge.webViewPanes.length]).toEqual([1, 0, 1]);
    expect(first[0]).toContain("{\"name\":\"notes.note\",\"instance\":\"todo\"}");
    expect(bridge.webViewPanes[0]).toContain("{\"name\":\"notes.note\",\"instance\":\"plan\"}");
    expect(bridge.webViewPanes[0]).not.toContain("todo");
  });

  it("asks the main process to keep the page of each open view in the window, in its order there, before its tab moves to another group or its content leaves", async () => {
    const [first, second, unmounted, closed] = [await openAsync(), await openAsync(), await openAsync(), await openAsync()];
    second.mount(host);
    first.mount(host);
    closed.mount(host);
    closed.close();
    const layout = TestBed.inject(LayoutService);
    const keeps = (): string[] => bridge.webViewCalls.filter(t => t.startsWith("keep"));

    layout.activate(todo);
    layout.activate(plan);
    const inGroup = keeps();
    liveViews.prepareLeave(todo);
    const otherLeft = keeps();
    layout.place(plan, new SplitDropTarget(layout.layout().documents.id, PanelEdge.Right));
    const moved = keeps();
    bridge.webViewCalls.length = 0;
    liveViews.prepareLeave(plan);
    const left = keeps();

    expect([inGroup, otherLeft, moved, left, unmounted.isClosed]).toEqual([[], [], ["keep notes 2, notes 1"], ["keep notes 2, notes 1"], false]);
  });

  it("asks the main process to keep a tab's views as its content leaves a slot, and to expect them, in their order there, just before it enters another", async () => {
    const [first, second, outside] = [await openAsync(), await openAsync(), await openAsync()];
    const content = liveViews.show(plan, slot, false).element;
    const place = content.appendChild(document.createElement("div"));
    Object.assign(place.style, { position: "relative", width: "10rem", height: "6rem" });
    second.mount(place);
    first.mount(place);
    outside.mount(host);
    const other = document.body.appendChild(document.createElement("div"));
    const entered: boolean[] = [];
    vi.spyOn(bridge, "expectWebView").mockImplementation((moduleId, view) => {
      entered.push(content.isConnected && content.parentElement === other);
      bridge.webViewCalls.push(`expect ${moduleId} ${view}`);
      return true;
    });

    liveViews.show(plan, other, false);
    TestBed.tick();
    other.remove();

    expect(bridge.webViewCalls.filter(t => /^(keep|expect)/.test(t))).toEqual(["keep notes 2, notes 1, notes 3", "expect notes 2", "expect notes 1"]);
    expect(entered).toEqual([false, false]);
  });

  it("asks for the last time whether a mounted view has a page once 15 answers in a row said it has none, starting over when its element leaves the window or its page started", async () => {
    const handle = await openAsync();
    await openAsync();
    const last = (): string[] => bridge.webViewPageChecks.filter(t => t.startsWith("last"));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      handle.mount(host);
      await vi.advanceTimersByTimeAsync(14_000);
      handle.mount(host);
      host.remove();
      await vi.advanceTimersByTimeAsync(5_000);
      document.body.append(host);
      await vi.advanceTimersByTimeAsync(14_000);
      bridge.webViewWithoutPage = Promise.resolve(false);
      await vi.advanceTimersByTimeAsync(1_000);
      const asked = last();
      await vi.advanceTimersByTimeAsync(30_000);
      bridge.webViewWithoutPage = Promise.resolve(true);
      await vi.advanceTimersByTimeAsync(14_000);
      const early = last();
      await vi.advanceTimersByTimeAsync(1_000);

      const due = `last check notes ${handle.id}`;
      expect([asked, early, last()]).toEqual([[due], [due], [due, due]]);
      expect(bridge.webViewPageChecks.filter(t => !t.endsWith(` ${handle.id}`))).toEqual([]);
    }
    finally {
      vi.useRealTimers();
    }
  });

  it("counts one check for the time the main process doesn't answer, however long", async () => {
    const handle = await openAsync();
    let answer: (isWithoutPage: boolean) => void = () => undefined;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      handle.mount(host);
      await vi.advanceTimersByTimeAsync(5_000);
      bridge.webViewWithoutPage = new Promise<boolean>(resolve => answer = resolve);
      await vi.advanceTimersByTimeAsync(600_000);
      const asked = bridge.webViewPageChecks.length;
      answer(true);
      await vi.advanceTimersByTimeAsync(8_000);
      const early = bridge.webViewPageChecks.filter(t => t.startsWith("last"));
      await vi.advanceTimersByTimeAsync(1_000);

      expect([asked, early, bridge.webViewPageChecks.length, bridge.webViewPageChecks.at(-1)]).toEqual([6, [], 15, `last check notes ${handle.id}`]);
    }
    finally {
      vi.useRealTimers();
    }
  });

  it("ends its checks once the main process connected the page its element has, not for another page or before the element has one, and checks again once the view is mounted anew", async () => {
    const handle = await openAsync();
    const other = document.body.appendChild(document.createElement("div"));
    const checksAfterAsync = async (milliseconds: number): Promise<number> => {
      bridge.webViewPageChecks.splice(0);
      await vi.advanceTimersByTimeAsync(milliseconds);
      return bridge.webViewPageChecks.length;
    };
    bridge.webViewWithoutPage = Promise.resolve(7);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      handle.mount(host);
      const withoutPage = await checksAfterAsync(20_000);
      handle.guest.getWebContentsId = (): number => 8;
      const withAnother = await checksAfterAsync(20_000);
      handle.guest.getWebContentsId = (): number => 7;
      const connected = await checksAfterAsync(20_000);
      handle.guest.getWebContentsId = (): number => 9;
      handle.mount(other);
      const anew = await checksAfterAsync(20_000);

      expect([withoutPage, withAnother, connected, anew]).toEqual([20, 20, 1, 20]);
    }
    finally {
      vi.useRealTimers();
      other.remove();
    }
  });

  it("checks neither a view whose page started, also while an answer is due, nor one that closed, and checks again for a view whose tab enters another place", async () => {
    const content = liveViews.show(plan, slot, false).element;
    const place = content.appendChild(document.createElement("div"));
    const [started, closed] = [await openAsync(), await openAsync()];
    const other = document.body.appendChild(document.createElement("div"));
    let answer: (isWithoutPage: boolean) => void = () => undefined;
    bridge.webViewWithoutPage = new Promise<boolean>(resolve => answer = resolve);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      started.mount(place);
      closed.mount(place);
      await vi.advanceTimersByTimeAsync(1_000);
      attach(started, 7);
      closed.close();
      answer(true);
      await vi.advanceTimersByTimeAsync(60_000);
      const before = bridge.webViewPageChecks.splice(0);
      liveViews.show(plan, other, false);
      await vi.advanceTimersByTimeAsync(15_000);

      expect(before).toEqual([`check notes ${started.id}`, `check notes ${closed.id}`]);
      expect([bridge.webViewPageChecks.length, bridge.webViewPageChecks.at(-1)]).toEqual([15, `last check notes ${started.id}`]);
    }
    finally {
      vi.useRealTimers();
      other.remove();
    }
  });

  it("tells the main process a view closes while its element is still in the window, then takes the element out", async () => {
    const handle = await openAsync();
    handle.mount(host);
    const connected: boolean[] = [];
    vi.spyOn(bridge, "closeWebView").mockImplementation(() => {
      connected.push(handle.guest.isConnected);
    });

    handle.close();

    expect([connected, handle.guest.isConnected]).toEqual([[true], false]);
  });

  it("tells the main process the window's shortcut keys but Mod+Slash, which a focused page keeps", () => {
    const keys = TestBed.inject(CommandService).shortcuts().keys.map(t => t.text);

    expect([keys.includes("Mod+Slash"), bridge.webViewKeys.at(-1)]).toEqual([true, keys.filter(t => t !== "Mod+Slash")]);
  });

  it("tells a page to hold the second press and cancels when the page loses focus", () => {
    const commands = TestBed.inject(CommandService);
    commands.setCommands([new CommandContribution("notes.open", "Open", null, "Mod+E D", () => Promise.resolve(null))]);
    const stroke = { key: "e", code: "KeyE", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false };

    bridge.publishWebViewShortcut({ ...stroke, press: 1 });
    expect(commands.shortcutHint()).toBe("Ctrl+E, …");
    bridge.publishWebViewShortcut(null);
    expect(commands.shortcutHint()).toBeNull();
    expect(bridge.shortcutAnswers).toEqual([[1, "waiting"]]);
  });

  it("sends a two-press Close tab back to the pop-up that had the keys", () => {
    const commands = TestBed.inject(CommandService);
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.keyBindings", value: { "desktop.closeTab": "Mod+E W" }, isSet: true });
    const stroke = { key: "e", code: "KeyE", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false, isInPopUp: true };

    bridge.publishWebViewShortcut({ ...stroke, press: 1 });
    bridge.publishWebViewShortcut({ ...stroke, key: "w", code: "KeyW", ctrlKey: false, press: 2 });

    expect(bridge.shortcutAnswers).toEqual([[1, "waiting"], [2, "closePopUp"]]);
    expect(commands.shortcutHint()).toBeNull();
  });

  it("runs a shortcut pressed in a view as one pressed in the window", () => {
    const dispatch = vi.spyOn(TestBed.inject(CommandService), "dispatch").mockReturnValue(true);

    bridge.publishWebViewShortcut({ key: "b", code: "KeyB", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false });

    expect(dispatch.mock.calls.map(([t, isPersons]) => `${t.type} ${t.key} ${t.code} ${t.ctrlKey} ${t.metaKey} ${isPersons}`)).toEqual(["keydown b KeyB true false true"]);
  });

  it("counts one of a pane's own keys pressed in its view as a press for its module, before the module hears of it", async () => {
    const handle = await openAsync();
    const presses = TestBed.inject(PersonPressService);
    const taken: boolean[] = [];
    handle.subscribe(() => taken.push(presses.take("notes")));

    bridge.publishWebViewEvent({ module: "notes", view: handle.id, kind: "Key", details: { name: "paste" } });
    bridge.publishWebViewEvent({ module: "notes", view: handle.id, kind: "WatchedKey", details: { name: "paste", isDown: true } });

    expect(taken).toEqual([true, false]);
  });

  it("asks the main process to paste into the view an element shows, and answers no for another element, a closed view and a refusal", async () => {
    const handle = await openAsync();
    const pasted = await service.pasteAsync(handle.guest);
    const other = await service.pasteAsync(host);
    bridge.webViewPasteAnswer = false;
    const refused = await service.pasteAsync(handle.guest);
    const asked = bridge.webViewCalls.filter(t => t.startsWith("paste "));
    handle.close();

    expect([pasted, other, refused, await service.pasteAsync(handle.guest)]).toEqual([true, false, false, false]);
    expect([asked, bridge.webViewCalls.filter(t => t.startsWith("paste "))]).toEqual([["paste notes 1", "paste notes 1"], ["paste notes 1", "paste notes 1"]]);
  });

  it("never closes a tab on a key pressed in a pop-up that the main process forwarded before it knew the key closes tabs, and runs the pop-up's other keys", () => {
    const commands = TestBed.inject(CommandService);
    const found = vi.spyOn(commands, "findWindowCommand").mockReturnValue("desktop.closeTab");
    const dispatch = vi.spyOn(commands, "dispatch").mockReturnValue(true);
    const stroke = { key: "b", code: "KeyB", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false };

    bridge.publishWebViewShortcut({ ...stroke, press: 1, isInPopUp: true });
    const inPopUp = dispatch.mock.calls.length;
    bridge.publishWebViewShortcut({ ...stroke, press: 2 });
    found.mockReturnValue("desktop.toggleLeftDock");
    bridge.publishWebViewShortcut({ ...stroke, press: 3, isInPopUp: true });

    expect([inPopUp, dispatch.mock.calls.length]).toEqual([0, 2]);
    expect(bridge.shortcutAnswers).toEqual([[1, true], [2, true], [3, true]]);
  });

  it("keeps a withdrawn page hidden and a shortcut waiting until the document has left full screen, even when neither request to leave settles", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const element = vi.spyOn(document, "fullscreenElement", "get").mockReturnValue(handle.guest);
    const exits = vi.spyOn(document, "exitFullscreen").mockImplementation(() => new Promise<void>(() => undefined));
    const seen: string[] = [];
    vi.spyOn(TestBed.inject(CommandService), "dispatch").mockImplementation(event => {
      seen.push(event.key);
      return true;
    });
    const full = (isFullScreen: boolean): void => bridge.publishWebViewEvent({ module: "notes", view: handle.id, kind: "FullScreen", details: { isFullScreen, origin: null } });

    full(true);
    full(false);
    bridge.publishWebViewShortcut({ key: "w", code: "KeyW", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false, press: 1 });

    const during = [...seen, getComputedStyle(handle.guest).visibility];
    element.mockReturnValue(null);
    document.dispatchEvent(new Event("fullscreenchange"));
    await Promise.resolve();

    expect(exits).toHaveBeenCalledTimes(2);
    expect(during).toEqual(["hidden"]);
    expect([...seen, getComputedStyle(handle.guest).visibility]).toEqual(["w", "visible"]);
    expect(bridge.shortcutAnswers).toEqual([[1, true]]);
  });

  it("offers a key pressed in a view that no command runs to the menu bar's access letters, and answers whether either took it", () => {
    vi.spyOn(TestBed.inject(CommandService), "dispatch").mockReturnValue(false);
    const offered: string[] = [];
    const stop = TestBed.inject(MenuBarService).setOpener(t => {
      offered.push(`${t.key} ${t.code} ${t.altKey}`);
      return t.key === "f";
    });
    const stroke = { key: "f", code: "KeyF", ctrlKey: false, altKey: true, shiftKey: false, metaKey: false };

    bridge.publishWebViewShortcut({ ...stroke, press: 1 });
    bridge.publishWebViewShortcut({ ...stroke, key: "q", code: "KeyQ", press: 2 });
    stop();
    bridge.publishWebViewShortcut({ ...stroke, press: 3 });

    expect(offered).toEqual(["f KeyF true", "q KeyQ true"]);
    expect(bridge.shortcutAnswers).toEqual([[1, true], [2, false], [3, false]]);
  });

  it("opens a layer over the view with the part's component, made with the part's injector, filling the view, above it, taking no pointer, and showing and hiding with it", async () => {
    const handle = await openAsync(layerInjector());
    handle.mount(host);
    handle.show();

    const layer = await handle.openLayerAsync(() => Promise.resolve(TestMarkComponent));
    TestBed.tick();
    const element = handle.frame.querySelector(".nol-web-view-layer");
    const mark = element?.querySelector(".nol-test-mark") ?? null;
    if (Object.isNullOrUndefined(element) || Object.isNull(mark))
      throw new Error("The layer didn't open.");
    const center = handle.guest.getBoundingClientRect();
    const top = document.elementFromPoint(center.left + center.width / 2, center.top + center.height / 2);
    const shown = getComputedStyle(element).visibility;
    handle.hide();
    const hidden = getComputedStyle(element).visibility;

    expect(layer.componentRef.instance).toBeInstanceOf(TestMarkComponent);
    expect(mark.textContent).toBe("Ada clicks Save");
    expect(boxOf(element)).toEqual(boxOf(handle.guest));
    expect([handle.guest.nextElementSibling, getComputedStyle(element).pointerEvents, top]).toEqual([element, "none", handle.guest]);
    expect([shown, hidden]).toEqual(["visible", "hidden"]);
    expect(bridge.webViewCalls.filter(t => !t.startsWith("open"))).toEqual([]);
  });

  it("closes a layer once: by its close, by a second layer of the view, or by its view closing", async () => {
    const handle = await openAsync(layerInjector());
    handle.mount(host);
    const first = await handle.openLayerAsync(() => Promise.resolve(TestMarkComponent));
    let isFirstClosed = false;
    void first.closed.then(() => {
      isFirstClosed = true;
    });
    const second = await handle.openLayerAsync(() => Promise.resolve(TestMarkComponent));
    await first.closed;
    const afterSecond = handle.frame.querySelectorAll(".nol-web-view-layer").length;
    second.close();
    second.close();
    const afterClose = handle.frame.querySelectorAll(".nol-web-view-layer").length;
    const third = await handle.openLayerAsync(() => Promise.resolve(TestMarkComponent));
    handle.close();
    await third.closed;

    expect([isFirstClosed, afterSecond, afterClose, handle.frame.querySelectorAll(".nol-web-view-layer").length]).toEqual([true, 1, 0, 0]);
    expect(bridge.webViewCalls.filter(t => !t.startsWith("open"))).toEqual(["close notes 1"]);
  });

  it("says over a view that its site is held, once, beside a part's own layer, until the view leaves the site or closes", async () => {
    const handle = await openAsync(layerInjector());
    const other = await openAsync();
    handle.mount(host);
    handle.show();
    const count = (of: WebViewHandle): number => of.frame.querySelectorAll(".nol-sites-notice").length;
    const tell = (of: WebViewHandle, kind: WebViewInputKind): void => bridge.publishWebViewInput({
      module: "notes", view: of.id, kind, ...kind === WebViewInputKind.SitesHeld ? { offersDebianPackage: true } : {}
    });
    tell(handle, WebViewInputKind.SitesLeft);

    tell(handle, WebViewInputKind.SitesHeld);
    TestBed.tick();
    const once = count(handle);
    tell(handle, WebViewInputKind.SitesHeld);
    tell(other, WebViewInputKind.SitesHeld);
    const mark = await handle.openLayerAsync(() => Promise.resolve(TestMarkComponent));
    TestBed.tick();
    const beside = [count(handle), handle.frame.querySelectorAll(".nol-test-mark").length, handle.frame.textContent.includes("Install the Debian package instead.")];
    const center = handle.guest.getBoundingClientRect();
    const top = document.elementFromPoint(center.left + center.width / 2, center.top + 2);
    const isOnTop = !Object.isNullOrUndefined(top?.closest(".nol-sites-notice"));
    tell(handle, WebViewInputKind.SitesLeft);
    const left = count(handle);
    mark.close();
    tell(handle, WebViewInputKind.SitesHeld);
    TestBed.tick();
    const again = count(handle);
    other.close();

    expect([once, beside]).toEqual([1, [1, 1, true]]);
    expect([isOnTop, left, again, count(other)]).toEqual([true, 0, 1, 0]);
  });

  describe("a page's box", () => {
    let shown: WebViewHandle;

    beforeEach(async () => {
      shown = await openAsync();
      shown.mount(host);
      shown.show();
      shown.guest.tabIndex = 0;
      bridge.webViewCalls.length = 0;
    });

    afterEach(() => {
      shown.close();
    });

    function ask(id: number, kind: string = "Confirm", handle: WebViewHandle = shown): void {
      bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.Box, box: { id, kind, host: "example.com", text: "Go on?", preset: "Untitled", offersStop: id > 1 } });
      TestBed.tick();
    }

    function end(id: number): void {
      bridge.publishWebViewInput({ module: "notes", view: shown.id, kind: WebViewInputKind.BoxEnded, id });
    }

    function boxes(handle: WebViewHandle = shown): HTMLElement[] {
      return DomFixture.all(handle.frame, ".nol-page-box-cover");
    }

    function calls(): string[] {
      return bridge.webViewCalls.splice(0).filter(t => t.startsWith("box")).map(t => t.replace(/^box notes \d+ /u, String.empty));
    }

    function press(name: string): void {
      const event = new MouseEvent("click", { bubbles: true });
      Object.defineProperty(event, "timeStamp", { value: performance.now() + 600 });
      DomFixture.one(shown.frame, `[data-nol-page-box="${name}"]`).dispatchEvent(event);
    }

    it("covers that view's page only, says so to the main process and gives it the person's answer", () => {
      ask(1);
      const [box] = boxes();
      const cover = DomFixture.one(shown.frame, ".nol-page-box-cover");
      const covers = [boxOf(cover), boxOf(shown.guest)];
      const looks = [box?.querySelector("h2")?.textContent, box?.querySelectorAll("input").length, box?.querySelectorAll("button").length];
      const told = calls();
      press("Accept");

      expect(covers[0]).toEqual(covers[1]);
      expect(looks).toEqual(["example.com asks", 0, 2]);
      expect(told).toEqual(["{\"id\":1,\"outcome\":\"Shown\",\"text\":\"\",\"stops\":false}"]);
      expect([calls(), boxes().length]).toEqual([["{\"id\":1,\"outcome\":\"Accepted\",\"text\":\"\",\"stops\":false}"], 0]);
    });

    it.each([["Message", 0, 1, 0], ["Confirm", 0, 2, 0], ["Prompt", 1, 2, 0], ["Prompt", 1, 2, 1]])("gives a %s its field, buttons and check box (%i, %i, %i)", (kind, fields, buttons, checks) => {
      ask(checks + 1, kind);
      const [box] = boxes();

      expect([box?.querySelectorAll("input[nol-text-field]").length, box?.querySelectorAll("button").length, box?.querySelectorAll("nol-checkbox").length]).toEqual([fields, buttons, checks]);
    });

    it("answers at once that a view out of sight shows none", async () => {
      const other = await openAsync();
      calls();
      ask(1, "Confirm", other);
      const { length } = boxes(other);
      other.close();

      expect([length, calls()]).toEqual([0, ["{\"id\":1,\"outcome\":\"Hidden\",\"text\":\"\",\"stops\":false}"]]);
    });

    it("ends the box when the view goes out of sight or closes, and answers only for the first", () => {
      ask(1);
      calls();
      shown.hide();
      const hidden = [boxes().length, calls()];
      shown.show();
      ask(2);
      calls();
      shown.close();

      expect(hidden).toEqual([0, ["{\"id\":1,\"outcome\":\"Hidden\",\"text\":\"\",\"stops\":false}"]]);
      expect([boxes().length, calls()]).toEqual([0, []]);
    });

    it("ends the box the main process names, not a later one", () => {
      end(1);
      ask(1);
      ask(2);
      const both = boxes().length;
      end(1);
      const afterFirst = boxes().length;
      end(2);

      expect([both, afterFirst, boxes().length]).toEqual([1, 1, 0]);
    });

    it("takes the focus from its page and gives it back, and never from anywhere else", () => {
      shown.guest.focus();
      ask(1);
      const taken = DomFixture.one(shown.frame, "[data-nol-page-box=Accept]") === document.activeElement;
      end(1);
      const back = document.activeElement === shown.guest;
      const outside = slot.appendChild(document.createElement("button"));
      outside.focus();
      ask(2);
      const kept = document.activeElement === outside;
      end(2);

      expect([taken, back, kept, document.activeElement === outside]).toEqual([true, true, true, true]);
    });

    it("asks in the app's words whether to send a form again, and starts at Cancel wherever the focus was", () => {
      const outside = slot.appendChild(document.createElement("button"));
      outside.focus();
      ask(1, "SendAgain");
      const [box] = boxes();
      const labels = DomFixture.all(shown.frame, "[data-nol-page-box]").map(t => t.textContent.trim());

      expect([box?.querySelector("h2")?.textContent, ...labels]).toEqual(["Send the form to example.com again?", "Cancel", "Send again"]);
      expect(DomFixture.one(shown.frame, "[data-nol-page-box=Cancel]") === document.activeElement).toBe(true);
    });

    describe("after full screen", () => {
      beforeEach(() => {
        vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      function full(isFullScreen: boolean): void {
        bridge.publishWebViewEvent({ module: "notes", view: shown.id, kind: "FullScreen", details: { isFullScreen, origin: null } });
      }

      function lost(): number[] {
        return [0, 1, 2, 3, 4].map(() => {
          vi.advanceTimersToNextFrame();
          return shown.frame.getBoundingClientRect().height - shown.guest.getBoundingClientRect().height;
        });
      }

      it.each([[true, "after"], [false, "before"]])("makes the held page's view a pixel shorter for two frames, once, when the document left %s the box showed", isAfter => {
        const element = vi.spyOn(document, "fullscreenElement", "get").mockReturnValue(null);
        full(true);
        element.mockReturnValue(shown.guest);
        document.dispatchEvent(new Event("fullscreenchange"));
        full(false);
        const leave = (): void => {
          element.mockReturnValue(null);
          document.dispatchEvent(new Event("fullscreenchange"));
        };
        if (!isAfter)
          leave();
        const alone = lost();
        ask(1);
        if (isAfter)
          alone.push(...lost());
        if (isAfter)
          leave();
        const held = lost();
        end(1);
        ask(2);
        const next = lost();

        expect(alone.every(t => t === 0)).toBe(true);
        expect([held, next]).toEqual([[0, 1, 1, 0, 0], [0, 0, 0, 0, 0]]);
      });
    });
  });

  it("shows a swipe's arrow over the page's side it goes to until the swipe ends, the view is hidden or closes, and none over a hidden view", async () => {
    const handle = await openAsync();
    handle.mount(host);
    const arrows = (): readonly HTMLElement[] => [...handle.frame.querySelectorAll<HTMLElement>(".nol-swipe-arrow")];
    const swipe = (action: WebViewAction | null): readonly string[] => {
      bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.Swipe, action });
      TestBed.tick();
      return arrows().map(t => t.textContent);
    };

    const hidden = swipe(WebViewAction.Back);
    handle.show();
    const shown = [swipe(WebViewAction.Back), swipe(WebViewAction.Forward), swipe(null), swipe(WebViewAction.Back)];
    handle.hide();
    const hiddenAgain = arrows().length;
    handle.show();
    const back = [arrows().length, swipe(WebViewAction.Back).length];
    handle.close();

    expect([hidden, shown]).toEqual([[], [["arrow_back"], ["arrow_forward"], [], ["arrow_back"]]]);
    expect([hiddenAgain, back, arrows().length]).toEqual([0, [0, 1], 0]);
  });

  it("lets a part place its own element by the view's own box, below a line above the page and at its top again once the line goes", async () => {
    const handle = await openAsync();
    const other = await openAsync();
    handle.mount(host);
    handle.show();
    const placed = document.createElement("div");
    placed.popover = "manual";
    placed.style.cssText = `position: fixed; inset: auto; top: anchor(top); right: anchor(right); width: 20px; height: 10px; margin: 0; padding: 0; border: 0; position-anchor: ${handle.anchorName}`;
    host.append(placed);
    placed.showPopover();
    const corner = (element: HTMLElement): readonly number[] => {
      const { top, right } = element.getBoundingClientRect();
      return [top, right].map(t => Math.round(t));
    };
    const before = [corner(placed), corner(handle.guest)];

    bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.KeyringLocked });
    TestBed.tick();
    const lined = [corner(placed), corner(handle.guest)];
    const line = handle.frame.querySelector<HTMLElement>("[role=status]");
    const height = Math.round(line?.getBoundingClientRect().height ?? 0);
    line?.querySelector("button")?.click();
    const after = [corner(placed), corner(handle.guest)];
    placed.remove();

    expect(other.anchorName).not.toBe(handle.anchorName);
    expect(before).toEqual([corner(host), corner(host)]);
    expect(height).toBeGreaterThan(0);
    expect(lined).toEqual(Array.from({ length: 2 }, () => [(before[0]?.[0] ?? 0) + height, before[0]?.[1]]));
    expect(after).toEqual(before);
  });

  it("lays a part's layer, the notice of a held site, the page's dialog and a swipe's arrow exactly over the page, below a line above it and over the whole view again once the line goes", async () => {
    const handle = await openAsync(layerInjector());
    handle.mount(host);
    handle.show();
    const publish = (input: Readonly<Record<string, unknown>>): void => bridge.publishWebViewInput({ module: "notes", view: handle.id, ...input });
    publish({ kind: WebViewInputKind.SitesHeld, offersDebianPackage: true });
    publish({ kind: WebViewInputKind.Box, box: { id: 1, kind: PageBoxKind.Confirm, host: "example.com", text: "Go on?", preset: "", offersStop: false } });
    publish({ kind: WebViewInputKind.Swipe, action: WebViewAction.Back });
    await handle.openLayerAsync(() => Promise.resolve(TestMarkComponent));
    TestBed.tick();
    const layers = (): readonly (readonly number[])[] => [".nol-test-mark", ".nol-sites-notice", ".nol-page-box-cover", ".nol-swipe-arrow"]
      .map(t => handle.frame.querySelector(t)?.closest(".nol-web-view-layer") ?? null)
      .map(t => Object.isNull(t) ? [] : boxOf(t));
    const everywhere = (box: readonly number[]): readonly (readonly number[])[] => Array.from({ length: 4 }, () => box);
    const before = [layers(), boxOf(handle.guest)];

    publish({ kind: WebViewInputKind.KeyringLocked });
    TestBed.tick();
    const lined = layers();
    const page = boxOf(handle.guest);
    handle.frame.querySelector<HTMLButtonElement>(".nol-keyring-notice button")?.click();
    TestBed.tick();
    const after = [layers(), boxOf(handle.guest)];

    expect(before).toEqual([everywhere(boxOf(host)), boxOf(host)]);
    expect(page).not.toEqual(boxOf(host));
    expect(lined).toEqual(everywhere(page));
    expect(after).toEqual(before);
  });

  it("says in a line above the page that the keyring protects nothing, once, gives the page the rest and all of it again once the person closes the line, and leaves the line out of full screen", async () => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();
    const lines = (): readonly HTMLElement[] => [...handle.frame.querySelectorAll<HTMLElement>("[role=status]")];
    const height = (): number => boxOf(handle.guest)[3] ?? 0;
    const tell = (kind: WebViewInputKind): void => bridge.publishWebViewInput({ module: "notes", view: handle.id, kind });
    const full = (isFullScreen: boolean): void => bridge.publishWebViewEvent({ module: "notes", view: handle.id, kind: "FullScreen", details: { isFullScreen, origin: null } });
    const before = boxOf(handle.guest);

    tell(WebViewInputKind.KeyringLocked);
    tell(WebViewInputKind.KeyringMissing);
    TestBed.tick();
    const line = lines()[0];
    const beside = [lines().length, line?.textContent.includes("is locked"), height() < (before[3] ?? 0), (line?.getBoundingClientRect().bottom ?? 0) <= handle.guest.getBoundingClientRect().top];
    const sized = boxOf(handle.guest);
    full(true);
    const covering = [handle.guest.getBoundingClientRect().height, line?.getBoundingClientRect().height];
    full(false);
    const back = boxOf(handle.guest);
    line?.querySelector("button")?.click();
    const after = [lines().length, boxOf(handle.guest)];
    tell(WebViewInputKind.KeyringMissing);
    TestBed.tick();
    const again = lines()[0]?.textContent.includes("found no keyring");
    handle.close();

    expect(beside).toEqual([1, true, true, true]);
    expect([covering, back]).toEqual([[innerHeight, 0], sized]);
    expect([after, again, lines().length]).toEqual([[0, before], true, 0]);
  });

  it.each([
    [WebViewInputKind.KeyringLocked, "Your system's keyring is locked, so other programs could read the sign-ins saved here. Unlock it and start Noldova Desktop Sample again."],
    [WebViewInputKind.KeyringMissing, "Noldova Desktop Sample found no keyring on this computer, so other programs could read the sign-ins saved here."],
    [WebViewInputKind.SignInsUnread,
      "Your system's keyring can't be opened. Your saved sign-ins are safe, but you can't use them now, and new ones won't be kept. Unlock the keyring and start Noldova Desktop Sample again."],
    [WebViewInputKind.KeychainRefused,
      "Your Keychain can't be opened. Your saved sign-ins are safe, but you can't use them now, and new ones won't be kept. Start Noldova Desktop Sample again and allow it to use the Keychain."]
  ])("says in the line what %s means for the person", async (kind, text) => {
    const handle = await openAsync();
    handle.mount(host);
    handle.show();

    bridge.publishWebViewInput({ module: "notes", view: handle.id, kind });
    TestBed.tick();
    const shown = handle.frame.querySelector("[role=status] p")?.textContent.trim();
    handle.close();

    expect(shown).toBe(text);
  });

  it("shows the notice of a view that its part hides, until the view leaves the site, but not over another view of the pane that the part shows", async () => {
    const handle = await openAsync();
    const other = await openAsync();
    handle.mount(host);
    other.mount(host);
    const tell = (kind: WebViewInputKind): void => bridge.publishWebViewInput({
      module: "notes", view: handle.id, kind, ...kind === WebViewInputKind.SitesHeld ? { offersDebianPackage: false } : {}
    });
    const read = (): string => getComputedStyle(handle.frame).visibility;
    const seen = [read()];
    tell(WebViewInputKind.SitesHeld);
    seen.push(read());
    other.show();
    seen.push(read());
    other.hide();
    seen.push(read());
    tell(WebViewInputKind.SitesLeft);
    seen.push(read());

    expect(seen).toEqual(["hidden", "visible", "hidden", "visible", "hidden"]);
  });

  it("rejects a layer whose view closed while its component loaded, and leaves none for a component that throws or a load that fails", async () => {
    const handle = await openAsync(layerInjector());
    const failure = new Error("load");

    const broken = await handle.openLayerAsync(() => Promise.resolve(TestBrokenMarkComponent)).catch((error: unknown) => error);
    const failed = await handle.openLayerAsync(() => Promise.reject(failure)).catch((error: unknown) => error);
    let load: (component: typeof TestMarkComponent) => void = () => undefined;
    const closing = handle.openLayerAsync(() => new Promise<typeof TestMarkComponent>(resolve => {
      load = resolve;
    }));
    handle.close();
    load(TestMarkComponent);
    const closedMeanwhile = await closing.catch((error: unknown) => error);

    expect(broken).toEqual(new Error("The mark has no activity."));
    expect(failed).toBe(failure);
    expect(closedMeanwhile).toBeInstanceOf(WebViewClosedException);
    expect(handle.frame.querySelectorAll(".nol-web-view-layer").length).toBe(0);
  });

  describe("an agent's input", () => {
    let person: HTMLButtonElement;

    beforeEach(() => {
      person = document.createElement("button");
      document.body.append(person);
    });

    afterEach(() => person.remove());

    async function focusableAsync(): Promise<WebViewHandle> {
      const handle = await openAsync();
      handle.mount(host);
      handle.show();
      handle.guest.tabIndex = -1;
      bridge.webViewCalls.length = 0;
      return handle;
    }

    function takeFocus(handle: WebViewHandle): void {
      HTMLElement.prototype.focus.call(handle.guest);
    }

    function input(handle: WebViewHandle, kind: WebViewInputKind, module: string = "notes"): void {
      bridge.publishWebViewInput({ module, view: handle.id, kind });
    }

    it("gives the person's focus back to the element that held it at once when an input moves the focus into the view, before the input ends", async () => {
      const handle = await focusableAsync();
      person.focus();

      input(handle, WebViewInputKind.Start);
      takeFocus(handle);
      const whileOpen = document.activeElement;
      input(handle, WebViewInputKind.End);

      expect(whileOpen).toBe(person);
      expect(document.activeElement).toBe(person);
      expect(bridge.webViewCalls).toEqual([]);
    });

    it("gives the person's focus back at the end of an input that moved it into the view with no focusin, as a press does, and leaves a view the person's focus left alone", async () => {
      const handle = await focusableAsync();
      const hideFocusIn = (event: Event): void => event.stopPropagation();
      document.addEventListener("focusin", hideFocusIn, true);
      person.focus();

      input(handle, WebViewInputKind.Start);
      takeFocus(handle);
      const whileOpen = document.activeElement === handle.guest;
      input(handle, WebViewInputKind.End);
      const afterEnd = document.activeElement;
      input(handle, WebViewInputKind.Start);
      takeFocus(handle);
      handle.guest.blur();
      input(handle, WebViewInputKind.End);
      document.removeEventListener("focusin", hideFocusIn, true);

      expect([whileOpen, afterEnd, document.activeElement]).toEqual([true, person, document.body]);
      expect(bridge.webViewCalls).toEqual([]);
    });

    it("releases the page's focus once the person's own focus enters the view, and at the end of an input during which the person's focus was in the view", async () => {
      const handle = await focusableAsync();
      person.focus();
      input(handle, WebViewInputKind.Start);
      input(handle, WebViewInputKind.End);

      takeFocus(handle);
      const afterPerson = [...bridge.webViewCalls];
      input(handle, WebViewInputKind.Start);
      handle.guest.blur();
      takeFocus(handle);
      input(handle, WebViewInputKind.End);

      expect(afterPerson).toEqual(["release notes 1"]);
      expect(document.activeElement).toBe(handle.guest);
      expect(bridge.webViewCalls).toEqual(["release notes 1", "release notes 1"]);
    });

    it("gives the focus back to the element the person went to last, for each move while any of overlapping inputs is open", async () => {
      const handle = await focusableAsync();
      const other = document.body.appendChild(document.createElement("button"));
      person.focus();

      input(handle, WebViewInputKind.Start);
      other.focus();
      input(handle, WebViewInputKind.Start);
      takeFocus(handle);
      const afterFirst = document.activeElement;
      input(handle, WebViewInputKind.End);
      takeFocus(handle);
      const afterSecond = document.activeElement;
      input(handle, WebViewInputKind.End);
      other.remove();

      expect([afterFirst, afterSecond]).toEqual([other, other]);
      expect(bridge.webViewCalls).toEqual([]);
    });

    it("gives the focus back to the person's element, not to one the window focused on its own for a module meanwhile", async () => {
      const handle = await focusableAsync();
      const other = document.body.appendChild(document.createElement("button"));
      person.focus();

      input(handle, WebViewInputKind.Start);
      TestBed.inject(AutomaticFocusService).run(() => other.focus());
      const meanwhile = document.activeElement;
      takeFocus(handle);
      other.remove();

      expect(meanwhile).toBe(other);
      expect(document.activeElement).toBe(person);
      input(handle, WebViewInputKind.End);
    });

    it("tells nothing around the page of a focus it gave back at once, so nobody takes the page for the person's place, but of one the page keeps", async () => {
      const handle = await focusableAsync();
      const heard: (EventTarget | null)[] = [];
      const hear = (event: Event): number => heard.push(event.target);
      host.addEventListener("focusin", hear);
      person.focus();

      input(handle, WebViewInputKind.Start);
      takeFocus(handle);
      person.remove();
      takeFocus(handle);
      const whileOpen = [...heard];
      input(handle, WebViewInputKind.End);
      takeFocus(handle);
      host.removeEventListener("focusin", hear);

      expect(whileOpen).toEqual([]);
      expect(heard).toEqual([handle.guest]);
    });

    it("tells around the page that it has the focus when the window only loses its own to it, and not while an input holds the person's place elsewhere until they press in the page", async () => {
      const handle = await focusableAsync();
      const heard: Event[] = [];
      const isGuest = (event: Event): boolean => event.target === handle.guest;
      const hear = (event: Event): void => void (isGuest(event) && heard.push(event));
      const hideOwn = (event: Event): void => {
        if (event.isTrusted && isGuest(event))
          event.stopPropagation();
      };
      window.addEventListener("focusin", hideOwn, true);
      host.addEventListener("focusin", hear);
      try {
        person.focus();
        window.dispatchEvent(new Event("blur"));
        const elsewhere = heard.length;
        takeFocus(handle);
        window.dispatchEvent(new Event("blur"));
        const pressed = heard.length;
        person.focus();
        handle.guest.focus();
        const moved = heard.length;
        person.focus();
        input(handle, WebViewInputKind.Start);
        takeFocus(handle);
        window.dispatchEvent(new Event("blur"));
        const held = heard.length;
        input(handle, WebViewInputKind.Press);

        expect([elsewhere, pressed, moved, held, heard.length]).toEqual([0, 1, 2, 2, 3]);
        expect(heard.some(t => t.isTrusted)).toBe(false);
      }
      finally {
        window.removeEventListener("focusin", hideOwn, true);
        host.removeEventListener("focusin", hear);
      }
    });

    it("tells the person's own press in the page after it took an agent's focus out of the page while nothing held theirs", async () => {
      const handle = await focusableAsync();
      let heard = 0;
      const isGuest = (event: Event): boolean => event.target === handle.guest;
      const hear = (event: Event): void => {
        heard += Number(isGuest(event));
      };
      const hideOwn = (event: Event): void => {
        if (event.isTrusted && isGuest(event))
          event.stopPropagation();
      };
      host.addEventListener("focusin", hear);
      try {
        person.focus();
        person.blur();
        input(handle, WebViewInputKind.Start);
        takeFocus(handle);
        const takenOut = [document.activeElement, heard];
        input(handle, WebViewInputKind.End);
        window.addEventListener("focusin", hideOwn, true);
        takeFocus(handle);
        window.dispatchEvent(new Event("blur"));

        expect([takenOut, document.activeElement, heard]).toEqual([[document.body, 0], handle.guest, 1]);
      }
      finally {
        window.removeEventListener("focusin", hideOwn, true);
        host.removeEventListener("focusin", hear);
      }
    });

    it("takes the focus the window put on a tab once it shows", async () => {
      const handle = await focusableAsync();
      const focus = TestBed.inject(TabFocusService);
      handle.hide();
      person.focus();
      focus.notePlaced(handle.tab);
      const before = document.activeElement;

      handle.show();

      expect([before, document.activeElement]).toEqual([person, handle.guest]);
    });

    it("leaves the person's focus in the view when they press in the page while an input is open, and releases the page's focus at its end", async () => {
      const handle = await focusableAsync();
      person.focus();

      input(handle, WebViewInputKind.Press);
      input(handle, WebViewInputKind.Start);
      input(handle, WebViewInputKind.Press);
      takeFocus(handle);
      const whileOpen = [document.activeElement === handle.guest, [...bridge.webViewCalls]];
      input(handle, WebViewInputKind.End);

      expect(whileOpen).toEqual([true, []]);
      expect(document.activeElement).toBe(handle.guest);
      expect(bridge.webViewCalls).toEqual(["release notes 1"]);
    });

    it("leaves the focus in the view when the window gives it to the page for the person while an input is open, and releases the page's focus at its end", async () => {
      const handle = await focusableAsync();
      person.focus();

      input(handle, WebViewInputKind.Start);
      handle.guest.focus();
      const whileOpen = [document.activeElement === handle.guest, [...bridge.webViewCalls]];
      input(handle, WebViewInputKind.End);

      expect(whileOpen).toEqual([true, []]);
      expect(document.activeElement).toBe(handle.guest);
      expect(bridge.webViewCalls).toEqual(["release notes 1"]);
    });

    it("still gives the focus back from the next input after one during which the window focused the page for the person", async () => {
      const handle = await focusableAsync();
      person.focus();
      input(handle, WebViewInputKind.Start);
      handle.guest.focus();
      input(handle, WebViewInputKind.End);
      person.focus();

      input(handle, WebViewInputKind.Start);
      takeFocus(handle);
      input(handle, WebViewInputKind.End);

      expect(document.activeElement).toBe(person);
    });

    it("leaves the focus in the view once the person allows what the page asked for while an input is open", async () => {
      const handle = await focusableAsync();
      person.focus();

      input(handle, WebViewInputKind.Start);
      await handle.answerPermissionAsync("3", WebViewPermissionAnswer.AllowOnce);
      input(handle, WebViewInputKind.End);

      expect(document.activeElement).toBe(handle.guest);
    });

    it("gives the focus back to where the person went on after they had it in the view, at once and at the input's end", async () => {
      const handle = await focusableAsync();
      const hideFocusIn = (event: Event): void => event.stopPropagation();
      person.focus();
      input(handle, WebViewInputKind.Start);
      handle.guest.focus();
      person.focus();

      takeFocus(handle);
      const atOnce = document.activeElement;
      host.addEventListener("focusin", hideFocusIn, true);
      takeFocus(handle);
      input(handle, WebViewInputKind.End);
      host.removeEventListener("focusin", hideFocusIn, true);

      expect([atOnce, document.activeElement]).toEqual([person, person]);
      expect(bridge.webViewCalls).toEqual([]);
    });

    it("notes where the person goes from a view they were in or pressed in while an input is open", async () => {
      const handle = await focusableAsync();
      takeFocus(handle);
      bridge.webViewCalls.length = 0;
      input(handle, WebViewInputKind.Start);
      document.dispatchEvent(new FocusEvent("focusin"));
      const unmoved = handle.keptFocus;
      person.focus();
      const moved = handle.keptFocus;
      input(handle, WebViewInputKind.Press);
      const pressed = handle.keptFocus;
      person.blur();
      person.focus();

      expect([unmoved, moved, pressed, handle.keptFocus]).toEqual([null, person, null, person]);
    });

    it("leaves the focus in the view after a box of its page had it while an input is open", async () => {
      const handle = await focusableAsync();
      takeFocus(handle);
      input(handle, WebViewInputKind.Start);
      const box = { id: 1, kind: PageBoxKind.Message, host: "example.com", text: "Go on?", preset: "Untitled", offersStop: false };
      bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.Box, box });
      await vi.waitFor(() => expect(handle.frame.querySelector(".nol-page-box-cover")?.contains(document.activeElement)).toBe(true));
      bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.BoxEnded, id: 1 });

      expect(document.activeElement).toBe(handle.guest);
    });

    it("leaves the focus in the view when a part of the window that had it gives it back to the page while an input is open, still in the window or removed", async () => {
      const handle = await focusableAsync();
      takeFocus(handle);
      input(handle, WebViewInputKind.Start);

      person.focus();
      handle.guest.focus();
      const whileThere = document.activeElement;
      person.focus();
      person.remove();
      handle.guest.focus();
      const onceRemoved = document.activeElement;
      input(handle, WebViewInputKind.End);

      expect([whileThere, onceRemoved, document.activeElement]).toEqual([handle.guest, handle.guest, handle.guest]);
    });

    it("gives the focus back to the page the person is in when an input takes it for another page, with an input open in both, and follows them from page to page", async () => {
      const first = await focusableAsync();
      const second = await focusableAsync();
      first.frame.style.setProperty("visibility", "visible");
      const entered: EventTarget[] = [];
      host.addEventListener("focusin", event => entered.push(event.target ?? document));
      second.guest.focus();
      input(first, WebViewInputKind.Start);
      input(second, WebViewInputKind.Start);

      takeFocus(first);
      const [afterTake, moves] = [document.activeElement, entered.length];
      first.guest.focus();
      const moved = document.activeElement;
      takeFocus(second);

      expect([afterTake, moves]).toEqual([second.guest, 2]);
      expect([moved, document.activeElement]).toEqual([first.guest, first.guest]);
    });

    it("leaves the focus in the page the person is in once both pages' inputs, each taking it, have ended", async () => {
      const first = await focusableAsync();
      const second = await focusableAsync();
      first.frame.style.setProperty("visibility", "visible");
      second.guest.focus();
      input(first, WebViewInputKind.Start);
      input(second, WebViewInputKind.Start);

      takeFocus(first);
      input(first, WebViewInputKind.End);
      const afterFirst = document.activeElement;
      takeFocus(second);
      input(second, WebViewInputKind.End);

      expect([afterFirst, document.activeElement]).toEqual([second.guest, second.guest]);
    });

    it("doesn't take another page's input for the person when both took the focus with nothing focused before, until the person goes to one of them", async () => {
      const first = await focusableAsync();
      const second = await focusableAsync();
      first.frame.style.setProperty("visibility", "visible");
      person.blur();
      input(first, WebViewInputKind.Start);
      input(second, WebViewInputKind.Start);

      takeFocus(first);
      takeFocus(second);
      const afterBoth = document.activeElement;
      first.guest.focus();
      takeFocus(second);

      expect([afterBoth, document.activeElement]).toEqual([document.body, first.guest]);
    });

    it("gives the focus back to the person's element when the window moves it into the page on its own while an input is open, and leaves it there with none open", async () => {
      const handle = await focusableAsync();
      const automatic = TestBed.inject(AutomaticFocusService);
      person.focus();

      input(handle, WebViewInputKind.Start);
      automatic.run(() => handle.guest.focus());
      const whileOpen = document.activeElement;
      input(handle, WebViewInputKind.End);
      automatic.run(() => handle.guest.focus());

      expect([whileOpen, document.activeElement]).toEqual([person, handle.guest]);
    });

    it("gives the focus back to the person's element, not to the page, when a box of the page they went into ends while an input is open", async () => {
      const handle = await focusableAsync();
      person.focus();
      input(handle, WebViewInputKind.Start);
      const box = { id: 1, kind: PageBoxKind.Message, host: "example.com", text: "Go on?", preset: "Untitled", offersStop: false };
      bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.Box, box });
      await vi.waitFor(() => expect(handle.frame.querySelector(".nol-page-box-cover button")).not.toBeNull());
      const shown = document.activeElement;
      DomFixture.one(handle.frame, ".nol-page-box-cover button").focus();
      bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.BoxEnded, id: 1 });

      expect([shown, document.activeElement]).toEqual([person, person]);
    });

    describe("while the page's own focus is still on its way", () => {
      let settle: (isInFront: unknown) => void;

      beforeEach(() => holdAnswer());

      function holdAnswer(): void {
        bridge.inFront = new Promise(resolve => {
          settle = resolve;
        });
      }

      async function answerAsync(answer: unknown = true): Promise<void> {
        settle(answer);
        await new Promise(resolve => requestAnimationFrame(resolve));
      }

      it("gives the focus back to what took it last in the window once the main process answers, and tells nothing around the page that the page took it late", async () => {
        const handle = await focusableAsync();
        const other = document.createElement("button");
        document.body.append(other);
        handle.guest.focus();
        other.focus();
        person.focus();
        const told = vi.fn();
        host.addEventListener("focusin", told);

        takeFocus(handle);
        await answerAsync();
        host.removeEventListener("focusin", told);
        other.remove();

        expect(document.activeElement).toBe(person);
        expect(told).not.toHaveBeenCalled();
      });

      it("asks the main process only once the page has the focus, since its answer to an earlier question comes before the page's late focus", async () => {
        const handle = await focusableAsync();
        const focused: (Element | null)[] = [];
        vi.spyOn(bridge, "readInFront").mockImplementation(() => {
          focused.push(document.activeElement);
          return new Promise(() => undefined);
        });

        handle.guest.focus();

        expect(focused).toEqual([handle.guest]);
      });

      it("gives it back too when the focus went into the page by itself, as with Tab, and when the main process refuses to answer", async () => {
        const handle = await focusableAsync();
        takeFocus(handle);
        person.focus();
        takeFocus(handle);

        await answerAsync(Promise.reject(new Error("refused")));

        expect(document.activeElement).toBe(person);
      });

      it.each([
        ["nothing else takes it", async (): Promise<void> => undefined],
        ["the window gives it to the page again", async (handle: WebViewHandle): Promise<void> => {
          person.focus();
          handle.guest.focus();
        }],
        ["the person presses on it in the window", async (handle: WebViewHandle): Promise<void> => {
          person.focus();
          await userEvent.click(handle.guest);
        }],
        ["the page says the person pressed in it", async (handle: WebViewHandle): Promise<void> => {
          person.focus();
          input(handle, WebViewInputKind.Press);
        }],
        ["what took it is gone", async (): Promise<void> => {
          person.focus();
          person.remove();
        }]
      ])("leaves the focus in the page when %s", async (_, act) => {
        const handle = await focusableAsync();
        handle.guest.focus();

        await act(handle);
        takeFocus(handle);
        await answerAsync();

        expect(document.activeElement).toBe(handle.guest);
      });

      it("leaves the focus where the person went on after it", async () => {
        const handle = await focusableAsync();
        handle.guest.focus();
        person.focus();

        await answerAsync();
        const afterAnswer = document.activeElement;
        takeFocus(handle);
        await answerAsync();

        expect([afterAnswer, document.activeElement]).toEqual([person, handle.guest]);
      });

      it("tells around the page that it has the focus after all when what took it goes only after the page took it late", async () => {
        const handle = await focusableAsync();
        handle.guest.focus();
        person.focus();
        const told = vi.fn();
        host.addEventListener("focusin", told);

        takeFocus(handle);
        const beforeAnswer = told.mock.calls.length;
        person.remove();
        await answerAsync();
        host.removeEventListener("focusin", told);

        expect([beforeAnswer, told.mock.calls.length]).toEqual([0, 1]);
        expect(document.activeElement).toBe(handle.guest);
      });

      it("gives it back to a focusable drawing that took it last, not to the button before it", async () => {
        const handle = await focusableAsync();
        const drawing = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        drawing.setAttribute("tabindex", "0");
        document.body.append(drawing);
        handle.guest.focus();
        person.focus();
        drawing.focus();

        takeFocus(handle);
        await answerAsync();
        const last = document.activeElement;
        drawing.remove();

        expect(last).toBe(drawing);
      });

      it.each([
        ["to what took it after two pages, whichever of them took it late last", async (): Promise<void> => undefined, (): Element => person],
        ["to neither when the person pressed in the second page meanwhile", async (second: WebViewHandle): Promise<void> => input(second, WebViewInputKind.Press),
          (second: WebViewHandle): Element => second.guest],
        ["to neither when the window gave it to the second page again", async (second: WebViewHandle): Promise<void> => second.guest.focus(),
          (second: WebViewHandle): Element => second.guest]
      ])("gives it back %s", async (_, act, placeOf) => {
        const first = await focusableAsync();
        const second = await focusableAsync();
        first.frame.style.setProperty("visibility", "visible");
        first.guest.focus();
        second.guest.focus();
        person.focus();

        takeFocus(first);
        await act(second);
        takeFocus(second);
        await answerAsync();

        expect(document.activeElement).toBe(placeOf(second));
      });

      it("doesn't take one page's late focus for the person's place while an agent's input in another is open", async () => {
        const first = await focusableAsync();
        const second = await focusableAsync();
        first.frame.style.setProperty("visibility", "visible");
        first.guest.focus();
        person.focus();

        input(second, WebViewInputKind.Start);
        takeFocus(first);
        takeFocus(second);
        const whileOpen = document.activeElement;
        input(second, WebViewInputKind.End);
        await answerAsync();

        expect([whileOpen, document.activeElement]).toEqual([person, person]);
      });

      it("leaves the page its late focus when what took it is gone, not taking the focus an agent's input in another view is about to give back for the person's place", async () => {
        const first = await focusableAsync();
        const second = await focusableAsync();
        first.frame.style.setProperty("visibility", "visible");
        const field = document.body.appendChild(document.createElement("input"));
        first.guest.focus();
        field.focus();

        input(second, WebViewInputKind.Start);
        field.remove();
        takeFocus(second);
        input(second, WebViewInputKind.End);
        takeFocus(first);
        await answerAsync();

        expect(document.activeElement).toBe(first.guest);
      });

      describe.each([["the same view", [0]], ["another view", [1]], ["both views", [0, 1]]] as const)("with an agent's input in %s", (_, inputs) => {
        it.each([
          ["late", "start", "answer", "end"],
          ["late", "start", "end", "answer"],
          ["late", "answer", "start", "end"],
          ["start", "late", "answer", "end"],
          ["start", "late", "end", "answer"],
          ["start", "end", "late", "answer"]
        ])("leaves the person's place to them in the order %s, %s, %s, %s, however either focus is told", async (...steps) => {
          const lost: string[] = [];
          const hideFocusIn = (event: Event): void => event.stopPropagation();
          const take = (handle: WebViewHandle, isTold: boolean): void => {
            if (!isTold)
              window.addEventListener("focusin", hideFocusIn, true);
            try {
              takeFocus(handle);
            }
            finally {
              window.removeEventListener("focusin", hideFocusIn, true);
            }
          };

          for (const isLateTold of [true, false])
            for (const press of ["none", "told", "untold"]) {
              holdAnswer();
              const views = [await focusableAsync(), await focusableAsync()] as const;
              views[0].frame.style.setProperty("visibility", "visible");
              views[0].guest.focus();
              person.focus();

              for (const step of steps)
                if (step === "late")
                  take(views[0], isLateTold);
                else if (step === "answer")
                  await answerAsync();
                else if (step === "end")
                  [...inputs].reverse().forEach(t => input(views[t], WebViewInputKind.End));
                else {
                  inputs.forEach(t => input(views[t], WebViewInputKind.Start));
                  if (press !== "none")
                    take(views[inputs.length > 1 ? 1 : inputs[0]], press === "told");
                }

              if (document.activeElement !== person)
                lost.push(`late focus told: ${String(isLateTold)}, press: ${press}`);
              views.forEach(t => t.close());
            }

          expect(lost).toEqual([]);
        });
      });

      it("leaves an agent's open press its focus until it ends, and gives it back to the person's place then, not to what the window focused on its own", async () => {
        const handle = await focusableAsync();
        const other = document.body.appendChild(document.createElement("button"));
        handle.guest.focus();
        person.focus();
        const hideFocusIn = (event: Event): void => event.stopPropagation();

        input(handle, WebViewInputKind.Start);
        TestBed.inject(AutomaticFocusService).run(() => other.focus());
        window.addEventListener("focusin", hideFocusIn, true);
        try {
          takeFocus(handle);
        }
        finally {
          window.removeEventListener("focusin", hideFocusIn, true);
        }
        await answerAsync();
        const whileOpen = document.activeElement;
        input(handle, WebViewInputKind.End);
        other.remove();

        expect([whileOpen, document.activeElement]).toEqual([handle.guest, person]);
      });

      it("waits for the answer to the last focus the window gave, not to an earlier one", async () => {
        const handle = await focusableAsync();
        handle.guest.focus();
        const settleFirst = settle;
        holdAnswer();
        handle.guest.focus();
        person.focus();

        settleFirst(true);
        await new Promise(resolve => requestAnimationFrame(resolve));
        takeFocus(handle);
        const afterFirst = document.activeElement;
        await answerAsync();

        expect([afterFirst, document.activeElement]).toEqual([handle.guest, person]);
      });
    });

    it("focuses the page's element with the options the window gives", async () => {
      const focusing = vi.spyOn(HTMLElement.prototype, "focus");
      const handle = await focusableAsync();

      handle.guest.focus({ preventScroll: true });

      expect(focusing.mock.calls).toEqual([[{ preventScroll: true }]]);
    });

    it("takes the focus out of its page as its view hides, and leaves it anywhere else", async () => {
      const handle = await focusableAsync();
      handle.guest.focus();
      const before = document.activeElement;

      handle.hide();
      const hidden = document.activeElement;
      handle.show();
      person.focus();
      handle.hide();

      expect([before, hidden, document.activeElement]).toEqual([handle.guest, document.body, person]);
    });

    it("leaves the focus in the page that has it when a view that is hidden, takes no input or is behind it asks for it late, until that view shows", async () => {
      const first = await focusableAsync();
      const second = await focusableAsync();
      first.show();
      first.guest.focus();

      await second.answerPermissionAsync("1", WebViewPermissionAnswer.Allow);
      const whileHidden = document.activeElement;
      second.frame.style.setProperty("visibility", "visible");
      second.frame.inert = true;
      await second.answerPermissionAsync("2", WebViewPermissionAnswer.Allow);
      const whileInert = document.activeElement;
      second.frame.inert = false;
      second.frame.style.removeProperty("visibility");
      control(second, true);
      await second.answerPermissionAsync("3", WebViewPermissionAnswer.Allow);
      const whileBehind = [getComputedStyle(second.guest).visibility, document.activeElement];
      second.show();
      await second.answerPermissionAsync("4", WebViewPermissionAnswer.Allow);

      expect([whileHidden, whileInert, ...whileBehind, document.activeElement]).toEqual([first.guest, first.guest, "visible", first.guest, second.guest]);
    });

    it("takes the focus out of another view's page before its own page takes it, and only then", async () => {
      const order: unknown[] = [];
      const { blur, focus } = HTMLElement.prototype;
      vi.spyOn(HTMLElement.prototype, "blur").mockImplementation(function (this: HTMLElement): void {
        order.push("leaves", this);
        blur.call(this);
      });
      vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (this: HTMLElement, options?: FocusOptions): void {
        order.push("enters", this);
        focus.call(this, options);
      });
      const first = await focusableAsync();
      const second = await focusableAsync();
      first.frame.style.setProperty("visibility", "visible");
      person.focus();
      order.length = 0;

      first.guest.focus();
      second.guest.focus();

      expect(order).toEqual(["enters", first.guest, "leaves", first.guest, "enters", second.guest]);
      expect(document.activeElement).toBe(second.guest);
    });

    it("leaves the focus alone for another module's or an unknown view's input and an end without a start", async () => {
      const handle = await focusableAsync();
      person.focus();

      input(handle, WebViewInputKind.End);
      input(handle, WebViewInputKind.Start, "browser");
      bridge.publishWebViewInput({ module: "notes", view: "9", kind: WebViewInputKind.Start });
      takeFocus(handle);
      input(handle, WebViewInputKind.End, "browser");
      bridge.publishWebViewInput({ module: "notes", view: "9", kind: WebViewInputKind.End });

      expect(document.activeElement).toBe(handle.guest);
      expect(bridge.webViewCalls).toEqual([]);
    });

    it("takes the focus out of the view when the person had nothing focused or the element they had left the page", async () => {
      const handle = await focusableAsync();
      person.blur();

      input(handle, WebViewInputKind.Start);
      takeFocus(handle);
      const withNothing = document.activeElement;
      input(handle, WebViewInputKind.End);
      person.focus();
      input(handle, WebViewInputKind.Start);
      person.remove();
      takeFocus(handle);
      const withRemoved = document.activeElement;
      input(handle, WebViewInputKind.End);

      expect([withNothing, withRemoved]).toEqual([document.body, document.body]);
      expect(bridge.webViewCalls).toEqual([]);
    });

    it("takes the focus out of the view when the person's focus was on an element that is no HTML element, such as an SVG one", async () => {
      const handle = await focusableAsync();
      const drawing = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      drawing.setAttribute("tabindex", "0");
      document.body.append(drawing);
      drawing.focus();
      const before = document.activeElement === drawing;

      input(handle, WebViewInputKind.Start);
      takeFocus(handle);
      const after = document.activeElement;
      input(handle, WebViewInputKind.End);
      drawing.remove();

      expect([before, after]).toEqual([true, document.body]);
      expect(bridge.webViewCalls).toEqual([]);
    });

    it("tells the window's open panes of each press of the person's in a page, whether or not an agent's input is open, and of nothing else", async () => {
      const handle = await focusableAsync();
      const told = vi.spyOn(TestBed.inject(OpenPanesService), "noteOutsidePress");

      input(handle, WebViewInputKind.Press);
      const alone = told.mock.calls.length;
      input(handle, WebViewInputKind.Start);
      const started = told.mock.calls.length;
      input(handle, WebViewInputKind.Press);
      input(handle, WebViewInputKind.End);
      input(handle, WebViewInputKind.Press, "other");

      expect([alone, started, told.mock.calls.length]).toEqual([1, 1, 2]);
    });

    it("sends no release for a view whose page's focus was never held, or that closed during the input", async () => {
      const handle = await focusableAsync();
      takeFocus(handle);
      person.focus();
      input(handle, WebViewInputKind.Start);
      input(handle, WebViewInputKind.Press);
      handle.close();
      input(handle, WebViewInputKind.End);

      expect(bridge.webViewCalls.filter(t => t.startsWith("release"))).toEqual([]);
    });
  });

  describe("a wait for the person's click or Escape in a page", () => {
    function dismiss(handle: WebViewHandle, watch: number, reason: WebViewDismissal): void {
      bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.Dismissed, dismissal: { watch, reason } });
    }

    function calls(): string[] {
      return bridge.webViewCalls.filter(t => t.startsWith("dismissal"));
    }

    it("tells each listener once what ended it, asks the main process once for several, and starts a new one after it", async () => {
      const handle = await openAsync();
      const heard: string[] = [];

      handle.watchDismissal(t => heard.push(`first ${t}`));
      const release = handle.watchDismissal(t => heard.push(`second ${t}`));
      dismiss(handle, 1, WebViewDismissal.Escape);
      dismiss(handle, 1, WebViewDismissal.Escape);
      release();
      handle.watchDismissal(t => heard.push(`third ${t}`));
      dismiss(handle, 2, WebViewDismissal.Navigation);

      expect(heard).toEqual(["first Escape", "second Escape", "third Navigation"]);
      expect(calls()).toEqual(["dismissal notes 1 1", "dismissal notes 1 2"]);
    });

    it("ends with its last listener's release, and doesn't take the end of a released one for its own", async () => {
      const handle = await openAsync();
      const heard: string[] = [];

      const releases = ["first", "second"].map(name => handle.watchDismissal(t => heard.push(`${name} ${t}`)));
      releases[0]?.();
      const afterFirst = calls();
      releases[1]?.();
      releases[1]?.();
      handle.watchDismissal(t => heard.push(`third ${t}`));
      dismiss(handle, 1, WebViewDismissal.Click);
      const afterLate = [...heard];
      dismiss(handle, 2, WebViewDismissal.Click);

      expect(afterFirst).toEqual(["dismissal notes 1 1"]);
      expect(calls()).toEqual(["dismissal notes 1 1", "dismissal notes 1 null", "dismissal notes 1 2"]);
      expect([afterLate, heard]).toEqual([[], ["third Click"]]);
    });

    it("tells the other listeners when one throws, and reports its error", async () => {
      const handle = await openAsync();
      const fault = new Error("The list is gone.");
      const heard: string[] = [];

      handle.watchDismissal(() => {
        throw fault;
      });
      handle.watchDismissal(t => heard.push(t));
      dismiss(handle, 1, WebViewDismissal.Click);

      expect([heard, errors]).toEqual([["Click"], [fault]]);
    });

    it("ends without a call as the view closes, and a closed view starts none", async () => {
      const handle = await openAsync();
      const heard: string[] = [];

      const release = handle.watchDismissal(t => heard.push(t));
      handle.close();
      release();
      dismiss(handle, 1, WebViewDismissal.Click);
      handle.watchDismissal(t => heard.push(t))();

      expect(heard).toEqual([]);
      expect(calls()).toEqual(["dismissal notes 1 1"]);
    });
  });

  describe("the link the person points at in a page", () => {
    function tell(handle: WebViewHandle, link: string | null): void {
      bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.Link, link: Object.isNull(link) ? null : { address: link, pointer: null } });
    }

    function calls(): string[] {
      return bridge.webViewCalls.filter(t => t.startsWith("link"));
    }

    it("tells each listener the address and that it is gone, and asks the main process once for several until the last one ends", async () => {
      const handle = await openAsync();
      const heard: string[] = [];

      const releases = ["first", "second"].map(name => handle.watchLink(t => heard.push(`${name} ${String(t?.address)}`)));
      tell(handle, "https://example.com/a");
      releases[0]?.();
      releases[0]?.();
      tell(handle, null);
      const whileOne = calls();
      releases[1]?.();
      tell(handle, "https://example.com/b");
      handle.watchLink(t => heard.push(`third ${String(t?.address)}`));

      expect(heard).toEqual(["first https://example.com/a", "second https://example.com/a", "second undefined"]);
      expect(whileOne).toEqual(["link notes 1 true"]);
      expect(calls()).toEqual(["link notes 1 true", "link notes 1 false", "link notes 1 true"]);
    });

    it("tells where in the view the person's mouse is, wherever the view is in its window, and no place when none is known", async () => {
      const handle = await openAsync();
      const heard: (IWebViewLink | null)[] = [];
      vi.spyOn(handle.guest, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 40, 600, 300));

      handle.watchLink(t => heard.push(t));
      for (const pointer of [{ x: 130, y: 320.5 }, null])
        bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.Link, link: { address: "https://example.com/a", pointer } });

      expect(heard).toEqual([{ address: "https://example.com/a", pointer: { x: 30, y: 280.5 } }, { address: "https://example.com/a", pointer: null }]);
    });

    it("counts a listener given twice as two", async () => {
      const handle = await openAsync();
      const heard: (string | undefined)[] = [];
      const listener = (link: IWebViewLink | null): void => void heard.push(link?.address);

      handle.watchLink(listener)();
      const release = handle.watchLink(listener);
      handle.watchLink(listener);
      release();
      tell(handle, "https://example.com/a");

      expect(heard).toEqual(["https://example.com/a"]);
    });

    it("tells the other listeners when one throws, and reports its error", async () => {
      const handle = await openAsync();
      const fault = new Error("The label is gone.");
      const heard: (string | undefined)[] = [];

      handle.watchLink(() => {
        throw fault;
      });
      handle.watchLink(t => heard.push(t?.address));
      tell(handle, "https://example.com/a");

      expect([heard, errors]).toEqual([["https://example.com/a"], [fault]]);
    });

    it("ends without a call as the view closes, and a closed view starts none", async () => {
      const handle = await openAsync();
      const heard: (string | undefined)[] = [];

      const release = handle.watchLink(t => heard.push(t?.address));
      handle.close();
      release();
      tell(handle, "https://example.com/a");
      handle.watchLink(t => heard.push(t?.address))();

      expect(heard).toEqual([]);
      expect(calls()).toEqual(["link notes 1 true"]);
    });
  });
});
