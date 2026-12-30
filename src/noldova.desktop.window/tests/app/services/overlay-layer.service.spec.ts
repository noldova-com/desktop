/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import type { JsonObject } from "@noldova/context.json";
import { userEvent } from "vitest/browser";

import { LayerPressService } from "../../../src/app/services/layer-press.service";
import { OverlayLayerService } from "../../../src/app/services/overlay-layer.service";
import { WindowDocumentsService } from "../../../src/app/services/window-documents.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("OverlayLayerService", () => {
  const area: JsonObject = { x: 300, y: 40, width: 200, height: 400 };
  let bridge: PreloadBridgeFixture;
  let frame: HTMLIFrameElement;
  let layer: Document;
  let added: Element[];

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    frame = document.createElement("iframe");
    document.body.append(frame);
    const opened = frame.contentWindow;
    if (opened === null)
      throw new Error("The frame has no window.");
    layer = opened.document;
    vi.spyOn(window, "open").mockReturnValue(opened);
    added = [];
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    frame.remove();
    added.forEach(t => t.remove());
    document.documentElement.removeAttribute("data-layer-test");
    PreloadBridgeFixture.remove();
    vi.restoreAllMocks();
  });

  function addStyle(text: string): HTMLStyleElement {
    const style = document.createElement("style");
    style.textContent = text;
    added.push(style);
    document.head.append(style);
    return style;
  }

  async function coverAsync(): Promise<OverlayLayerService> {
    const service = TestBed.inject(OverlayLayerService);
    bridge.cover(area);
    await vi.waitFor(() => {
      const hold = service.show(new DOMRectReadOnly(0, 0, 1, 1), false);
      expect(hold).not.toBeNull();
      hold?.close();
    });
    await Promise.resolve();
    bridge.layerPlaces.splice(0);
    return service;
  }

  it("opens the layer once, as something first covers the page, takes every menu from then on, and shows nothing in it before its styles and fonts are there", async () => {
    const service = TestBed.inject(OverlayLayerService);
    bridge.cover();
    const before = [vi.mocked(window.open).mock.calls.length, service.areas().length];
    const beforeCovered = service.show(new DOMRectReadOnly(300, 40, 100, 100), true);

    bridge.cover(area);
    const atOnce = service.show(new DOMRectReadOnly(300, 40, 100, 100), true);
    bridge.cover();
    const uncovered = service.areas().length;
    bridge.cover(area, area);
    const covered = service.areas();
    bridge.cover(area);

    expect(before).toEqual([0, 0]);
    expect([beforeCovered, atOnce]).toEqual([null, null]);
    expect(vi.mocked(window.open).mock.calls).toEqual([["about:blank", "desktop-menus"]]);
    expect(uncovered).toBe(0);
    expect(covered.map(t => [t.left, t.top, t.right, t.bottom])).toEqual([[0, 0, Infinity, Infinity]]);
    expect(service.areas()).toBe(covered);
    await vi.waitFor(() => expect(service.show(new DOMRectReadOnly(300, 40, 100, 100), true)).not.toBeNull());
  });

  it("adds the layer to the window's documents, once", () => {
    const followed: Document[] = [];
    TestBed.inject(WindowDocumentsService).follow(t => followed.push(t));
    TestBed.inject(OverlayLayerService);

    bridge.cover(area);
    bridge.cover(area);

    expect(followed).toEqual([document, layer]);
  });

  it("passes the person's press on nothing the layer holds on, with its keys and its place in the window, and no press on what it holds, while a menu is open, or that no person made", async () => {
    const service = await coverAsync();
    const passes = TestBed.inject(LayerPressService);
    const pressAsync = (): Promise<void> => userEvent.click(frame, { position: { x: 10, y: 10 } });
    const take = (x: number, y: number): boolean => passes.take(new MouseEvent("mousedown", { button: 0, clientX: x, clientY: y }));
    const list = service.show(new DOMRectReadOnly(180, 100, 60, 100), false);
    await Promise.resolve();

    layer.documentElement.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    const synthetic = bridge.layerPresses.splice(0);
    await userEvent.keyboard("{Shift>}");
    await pressAsync();
    await userEvent.keyboard("{/Shift}");
    const onNothing = [bridge.layerPresses.splice(0), take(166, 86), take(166, 86)];
    await pressAsync();
    const elsewhere = [bridge.layerPresses.splice(0), take(300, 86)];
    const held = layer.createElement("div");
    held.style.cssText = "position:fixed;inset:0";
    list?.root.append(held);
    await pressAsync();
    const onHeld = [bridge.layerPresses.splice(0), take(166, 86)];
    held.remove();
    const menu = service.show(new DOMRectReadOnly(180, 100, 60, 100), true);
    layer.addEventListener("pointerdown", () => menu?.close(), { once: true });
    await pressAsync();

    expect(synthetic).toEqual([]);
    expect(onNothing).toEqual([[{ isPassed: true, modifiers: ["shift"] }], true, false]);
    expect(elsewhere).toEqual([[{ isPassed: true, modifiers: [] }], false]);
    expect(onHeld).toEqual([[{ isPassed: false, modifiers: [] }], false]);
    expect(bridge.layerPresses).toEqual([{ isPassed: false, modifiers: [] }]);
  });

  it("leaves menus in the page and logs it once when the layer can't be opened", () => {
    vi.mocked(window.open).mockReturnValue(null);
    const service = TestBed.inject(OverlayLayerService);

    bridge.cover(area);
    bridge.cover(area);

    expect(service.show(new DOMRectReadOnly(300, 40, 100, 100), true)).toBeNull();
    expect(bridge.errorsLogged).toEqual([[null, "The layer \"desktop-menus\" above the page couldn't be opened, so menus and lists stay in the page."]]);
  });

  it("makes the layer as large as the window for a menu, else as the open lists, tells the place once after the step, and hides it after the last", async () => {
    const service = await coverAsync();

    const menu = service.show(new DOMRectReadOnly(100.5, 60, 100, 80), true);
    const list = service.show(new DOMRectReadOnly(180, 100, 60.2, 100), false);
    const inStep = bridge.layerPlaces.length;
    await Promise.resolve();
    const open = { left: menu?.root.style.left, top: menu?.root.style.top, width: menu?.root.style.width, height: menu?.root.style.height };
    list?.move(new DOMRectReadOnly(180, 100, 60.2, 100));
    await Promise.resolve();
    menu?.move(new DOMRectReadOnly(20, 10, 180, 130));
    await Promise.resolve();
    menu?.close();
    await Promise.resolve();
    const listOnly = [list?.root.style.left, list?.root.style.top];
    const other = service.show(new DOMRectReadOnly(100.5, 60, 100, 80), false);
    await Promise.resolve();
    other?.close();
    list?.close();
    await Promise.resolve();

    expect(inStep).toBe(0);
    expect(menu?.root).toBe(list?.root);
    expect(open).toEqual({ left: "0px", top: "0px", width: `${window.innerWidth}px`, height: `${window.innerHeight}px` });
    expect(listOnly).toEqual(["-156px", "-76px"]);
    expect(bridge.layerPlaces).toEqual([
      ["desktop-menus", { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight, hasKeyboard: true }],
      ["desktop-menus", { x: 156, y: 76, width: 109, height: 148, hasKeyboard: false }],
      ["desktop-menus", { x: 76, y: 36, width: 189, height: 188, hasKeyboard: false }],
      ["desktop-menus", null]
    ]);
  });

  it.each([
    ["below", new DOMRectReadOnly(200, 60.5, 80, 34), { x: 176, y: 95, width: 148, height: 59 }],
    ["above", new DOMRectReadOnly(200, 134, 80, 34), { x: 176, y: 76, width: 148, height: 58 }],
    ["right of", new DOMRectReadOnly(100, 100, 96, 30), { x: 196, y: 76, width: 128, height: 78 }],
    ["left of", new DOMRectReadOnly(304, 100, 80, 30), { x: 176, y: 76, width: 128, height: 78 }],
    ["flush below", new DOMRectReadOnly(200, 60, 80, 40), { x: 176, y: 100, width: 148, height: 54 }],
    ["over", new DOMRectReadOnly(190, 90, 120, 60), { x: 176, y: 76, width: 148, height: 78 }]
  ])("keeps clear of the box a hover text stands %s, which needs the pointer", async (_name, from, expected) => {
    const service = await coverAsync();
    const opened = service.show(new DOMRectReadOnly(200, 100, 100, 30), false, from);
    await Promise.resolve();
    const moved = service.show(new DOMRectReadOnly(200, 100, 100, 30), false);
    opened?.close();
    moved?.move(new DOMRectReadOnly(200, 100, 100, 30), from);
    await Promise.resolve();
    moved?.close();
    await Promise.resolve();

    expect(bridge.layerPlaces).toEqual([["desktop-menus", { ...expected, hasKeyboard: false }], ["desktop-menus", null]]);
  });

  it("keeps the layer in the window and follows the window's size until the window closes", async () => {
    const service = await coverAsync();
    const { innerWidth, innerHeight } = window;

    const hold = service.show(new DOMRectReadOnly(-10, -10, innerWidth + 50, innerHeight + 50), false);
    await Promise.resolve();
    if (hold !== null)
      hold.root.style.width = "1px";
    window.dispatchEvent(new Event("resize"));
    const followed = hold?.root.style.width;
    TestBed.resetTestingModule();
    if (hold !== null)
      hold.root.style.width = "1px";
    window.dispatchEvent(new Event("resize"));

    expect(bridge.layerPlaces).toEqual([["desktop-menus", { x: 0, y: 0, width: innerWidth, height: innerHeight, hasKeyboard: false }]]);
    expect([followed, hold?.root.style.width]).toEqual([`${innerWidth}px`, "1px"]);
  });

  it("gives the layer the page's styles in their order, also those added, changed and removed later, and the page's attributes over a clear ground", async () => {
    const first = addStyle(".layer-test { color: rgb(1, 2, 3); }");
    document.documentElement.setAttribute("data-layer-test", "light");
    const service = await coverAsync();
    const probe = layer.createElement("div");
    probe.className = "layer-test";
    layer.body.append(probe);
    const colorOf = (): string | undefined => layer.defaultView?.getComputedStyle(probe).color;
    const seen = [colorOf(), layer.documentElement.getAttribute("data-layer-test")];

    addStyle(".layer-test { color: rgb(4, 5, 6); }");
    service.show(new DOMRectReadOnly(0, 0, 10, 10), true);
    seen.push(colorOf());
    first.textContent = ".layer-test { color: rgb(7, 8, 9) !important; }";
    document.documentElement.setAttribute("data-layer-test", "dark");
    await vi.waitFor(() => expect(colorOf()).toBe("rgb(7, 8, 9)"));
    seen.push(layer.documentElement.getAttribute("data-layer-test"));
    const early = document.createElement("style");
    added.push(early);
    document.head.prepend(early);
    first.remove();
    document.documentElement.removeAttribute("data-layer-test");
    await vi.waitFor(() => expect(colorOf()).toBe("rgb(4, 5, 6)"));

    expect(seen).toEqual(["rgb(1, 2, 3)", "light", "rgb(4, 5, 6)", "dark"]);
    expect(layer.documentElement.hasAttribute("data-layer-test")).toBe(false);
    expect(layer.head.childElementCount).toBe(document.head.querySelectorAll("style, link[rel=stylesheet]").length);
    expect(layer.defaultView?.getComputedStyle(layer.body).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  });

  it("follows a style sheet that changes in place, and lets one go that is a style sheet no more", async () => {
    const style = addStyle(".layer-test { background-color: rgb(1, 2, 3); }");
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "data:text/css,.layer-test{border-left:1px solid rgb(4,5,6)}";
    added.push(link);
    document.head.append(link);
    await coverAsync();
    const probe = layer.createElement("div");
    probe.className = "layer-test";
    layer.body.append(probe);
    const look = (): string => {
      const seen = layer.defaultView?.getComputedStyle(probe);
      return `${seen?.backgroundColor} ${seen?.borderLeftWidth}`;
    };
    const before = look();

    style.media = "not all";
    link.href = "data:text/css,.layer-test{border-left:7px solid rgb(4,5,6)}";
    await vi.waitFor(() => expect(look()).toBe("rgba(0, 0, 0, 0) 7px"));
    style.removeAttribute("media");
    link.rel = "alternate";
    await vi.waitFor(() => expect(look()).toBe("rgb(1, 2, 3) 0px"));

    expect(before).toBe("rgb(1, 2, 3) 1px");
    expect(layer.head.childElementCount).toBe(document.head.querySelectorAll("style, link[rel=stylesheet]").length);
  });

  it("waits for a linked style sheet, with its whole address, before it shows anything", async () => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.setAttribute("href", "data:text/css,.layer-linked{color:rgb(1,1,1)}");
    added.push(link);
    document.head.append(link);

    await coverAsync();

    const copies = [...layer.querySelectorAll("link")].filter(t => t.href === link.href);
    expect(copies).toHaveLength(1);
    expect(copies[0]?.sheet).not.toBeNull();
  });

  it("loads in the layer the fonts the page has loaded, now and later, and no other", async () => {
    addStyle("@font-face { font-family: \"Layer Used\"; src: local(\"Layer Used\"); } @font-face { font-family: \"Layer Unused\"; src: local(\"Layer Unused\"); }");
    const faces = [...document.fonts].filter(t => t.family.includes("Layer"));
    const [used] = faces;
    if (used === undefined)
      throw new Error("The page has no such font.");
    vi.spyOn(used, "status", "get").mockReturnValue("loaded");
    const loads = vi.spyOn(FontFace.prototype, "load");
    const opened = frame.contentWindow;
    const layerLoads = opened === null ? null : vi.spyOn(Reflect.get(opened, "FontFace").prototype, "load").mockResolvedValue(used);

    await coverAsync();
    const loaded = (): unknown[] => layerLoads?.mock.contexts.map(t => Reflect.get(Object(t), "family")).filter(t => String(t).includes("Layer")) ?? [];
    const first = loaded();
    document.fonts.dispatchEvent(new Event("loadingdone"));
    const again = loaded();

    expect(new Set(first)).toEqual(new Set([used.family]));
    expect(again).toEqual([...first, used.family]);
    expect(loads).not.toHaveBeenCalled();
  });
});
