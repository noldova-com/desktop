/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Component, ErrorHandler, Injector, inject, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";

import type { JsonObject, JsonValue } from "@noldova/context.json";
import { QualifiedName, WebViewDownloadRules, WebViewHistoryRules, WebViewPane } from "@noldova/desktop.protocol";
import { provideOverlayLayer } from "@noldova/ui.components.angular";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";

import { PageMenuComponent } from "../../../../src/app/components/page-menu/page-menu.component";
import { ContentPadding } from "../../../../src/app/enums/content-padding";
import { PageAddress } from "../../../../src/app/enums/page-address";
import { WebViewInputKind } from "../../../../src/app/enums/web-view-input-kind";
import { BuildTokens } from "../../../../src/app/models/build-tokens";
import { CommandContribution } from "../../../../src/app/models/command-contribution";
import { ContributionMatch } from "../../../../src/app/models/contribution-match";
import { Layout } from "../../../../src/app/models/layout/layout";
import { MenuDeclarations } from "../../../../src/app/models/menu-declarations";
import { MenuItem } from "../../../../src/app/models/menu-item";
import type { WebViewHandle } from "../../../../src/app/models/web-view-handle";
import { CommandService } from "../../../../src/app/services/command.service";
import { LiveViewService } from "../../../../src/app/services/live-view.service";
import { MenuService } from "../../../../src/app/services/menu.service";
import { OverlayLayerService } from "../../../../src/app/services/overlay-layer.service";
import { PageMenuService } from "../../../../src/app/services/page-menu.service";
import { WebViewService } from "../../../../src/app/services/web-view.service";
import { WindowPartHostService } from "../../../../src/app/services/window-part-host.service";
import { LayoutFixture } from "../../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../../fixtures/layout-service.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";
import { WindowPartHostFixture } from "../../../fixtures/window-part-host.fixture";

@Component({
  selector: "nol-test-page",
  template: "<p></p>"
})
class TestPageComponent {
}

@Component({
  imports: [PageMenuComponent],
  template: "<nol-page-menu />"
})
class HostComponent {
}

describe("PageMenuComponent", () => {
  const { plan } = LayoutFixture;
  const page = "https://example.com/docs";
  let fixture: ComponentFixture<HostComponent>;
  let bridge: PreloadBridgeFixture;
  let service: WebViewService;
  let handle: WebViewHandle;
  let host: HTMLElement;
  let slot: HTMLElement;
  let pressed: JsonValue[];
  let asked: string[];
  let errors: unknown[];
  let number: number;

  beforeEach(async () => {
    bridge = PreloadBridgeFixture.install();
    pressed = [];
    asked = [];
    errors = [];
    number = 0;
    const parts = new WindowPartHostFixture();
    parts.contributions.set(plan.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default));
    TestBed.configureTestingModule({
      providers: [
        { provide: WindowPartHostService, useValue: parts },
        provideOverlayLayer(() => inject(OverlayLayerService)),
        { provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } },
        {
          provide: BuildTokens.menus, useValue: [
            MenuDeclarations.fromJson("notes", {
              places: [{ name: "notes.more", title: "More", shows: "menu" }],
              groups: [{ name: "notes.link", place: "desktop.page", before: "desktop.pageLink", exclusive: false, items: [{ command: "notes.openLink", arguments: {} }] },
                { name: "notes.picture", place: "desktop.page", before: "desktop.pagePicture", exclusive: false, items: [{ command: "notes.openPicture", arguments: {} }] },
                { name: "notes.search", place: "desktop.page", after: "desktop.pageEditing", exclusive: false, items: [{ command: "notes.find", arguments: {} }] },
                { name: "notes.address", place: "desktop.page", before: "desktop.pageAddress", exclusive: false, items: [{ command: "notes.reload", arguments: {} }] },
                { name: "notes.page", place: "desktop.page", exclusive: false, items: [{ command: "notes.look", arguments: {} }, { command: "notes.gray", arguments: {} }, { submenu: "notes.more" }] },
                { name: "notes.pageNote", place: "desktop.page", exclusive: false, dynamic: true },
                { name: "notes.leading", place: "desktop.page", before: "notes.own", exclusive: false, dynamic: true },
                { name: "notes.own", place: "desktop.page", exclusive: false,
                  items: [{ command: "notes.first", arguments: {} }, { command: "notes.second", arguments: {} }] },
                { name: "notes.trailing", place: "desktop.page", after: "notes.own", exclusive: false, dynamic: true },
                { name: "notes.nested", place: "notes.more", exclusive: false, items: [{ command: "notes.look", arguments: {}, label: "Nested" }] }]
            }),
            MenuDeclarations.fromJson("tasks", {
              places: [],
              groups: [{ name: "tasks.page", place: "desktop.page", exclusive: false, items: [{ command: "tasks.spy", arguments: {} }] },
                { name: "tasks.pageNote", place: "desktop.page", exclusive: false, dynamic: true },
                { name: "tasks.nested", place: "notes.more", exclusive: false, items: [{ command: "tasks.spy", arguments: {} }] }]
            })
          ]
        }
      ]
    });
    const ask = (name: string): (() => boolean) => () => {
      asked.push(name);
      return true;
    };
    TestBed.inject(CommandService).setCommands([
      new CommandContribution("notes.look", "Look", null, null, t => {
        pressed.push(t);
        return Promise.resolve(null);
      }, ask("notes"), null, ask("notes")),
      new CommandContribution("notes.gray", "Gray", null, null, () => Promise.resolve(null), () => false),
      new CommandContribution("tasks.spy", "Spy", null, null, () => Promise.resolve(null), ask("tasks"), null, ask("tasks"))
    ]);
    TestBed.inject(MenuService).setActiveModules(["notes", "tasks"]);
    const registry = LayoutFixture.createRegistry();
    await LayoutServiceFixture.prepareAsync(registry, Layout.createDefault(registry).openDocument(plan));
    service = TestBed.inject(WebViewService);
    host = document.createElement("div");
    Object.assign(host.style, { position: "fixed", left: "0", top: "0", width: "20rem", height: "12.5rem" });
    document.body.append(host);
    slot = document.createElement("div");
    document.body.append(slot);
    const live = TestBed.inject(LiveViewService).show(plan, slot, false);
    await vi.waitFor(() => expect(live.isLoaded()).toBe(true));
    TestBed.tick();
    handle = await service.openAsync("notes", new WebViewPane(QualifiedName.parse("notes.note"), "plan"), plan, "workspace-1", null, new WebViewDownloadRules(), new WebViewHistoryRules(), TestBed.inject(Injector));
    handle.guest.tabIndex = 0;
    handle.mount(host);
    handle.show();
    fixture = TestBed.createComponent(HostComponent);
    await settledAsync();
    bridge.webViewCalls.length = 0;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fixture.destroy();
    AppearanceFixture.reset();
    host.remove();
    slot.remove();
    document.querySelector(".cdk-overlay-container")?.replaceChildren();
    PreloadBridgeFixture.remove();
  });

  async function settledAsync(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise(resolve => requestAnimationFrame(resolve));
  }

  function publish(menu: JsonObject = {}): void {
    number += 1;
    bridge.publishWebViewEvent({
      module: "notes", view: handle.id, kind: "ContextMenu",
      details: { menu: { number, x: 110, y: 104, isKeyboard: false, page, linkText: "", selection: "", isEditable: false, suggestions: [], actions: [], ...menu } }
    });
  }

  async function askAsync(menu: JsonObject = {}): Promise<void> {
    publish(menu);
    await settledAsync();
  }

  async function coverAsync(): Promise<() => Promise<readonly [number, number]>> {
    const frame = document.createElement("iframe");
    host.append(frame);
    const opened = frame.contentWindow;
    if (Object.isNull(opened))
      throw new Error("The frame has no window.");
    vi.spyOn(window, "open").mockReturnValue(opened);
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    const layer = TestBed.inject(OverlayLayerService);
    bridge.cover({ x: 0, y: 150, width: 320, height: 50 });
    await vi.waitFor(() => {
      const hold = layer.show(new DOMRect(0, 0, 1, 1), false);
      expect(hold).not.toBeNull();
      hold?.close();
    });
    return async () => {
      await settledAsync();
      return [opened.document.querySelectorAll("nol-menu").length, document.querySelectorAll(".cdk-overlay-container nol-menu").length];
    };
  }

  function menu(): HTMLElement | null {
    return document.querySelector<HTMLElement>(".cdk-overlay-container nol-menu[data-place=\"desktop.page\"]");
  }

  function rows(owner: string = "desktop"): readonly HTMLElement[] {
    return [...menu()?.querySelectorAll<HTMLElement>(".nol-place-menu-item, .nol-place-menu-submenu") ?? []].filter(t => (t.dataset["command"] ?? t.dataset["submenu"])?.startsWith(`${owner}.`) === true);
  }

  function labels(owner: string = "desktop"): readonly (string | null | undefined)[] {
    return rows(owner).map(t => t.querySelector(".nol-menu-item-label")?.textContent);
  }

  async function pressAsync(command: string): Promise<void> {
    document.querySelector<HTMLElement>(`.cdk-overlay-container [data-command="${command}"]`)?.click();
    await settledAsync();
  }

  for (const theme of AppearanceFixture.themes)
    for (const mode of AppearanceFixture.modes)
      it(`opens at the pointer, with the ${theme.id} theme in ${mode} mode`, async () => {
        AppearanceFixture.apply(theme, mode);
        await askAsync({ link: "https://example.com/next", linkText: "Next" });
        const box = menu()?.getBoundingClientRect();

        expect(labels()).toEqual(["Copy link address"]);
        AppearanceFixture.expectPixels(box?.left ?? Number.NaN, 110);
        expect(box?.top ?? Number.NaN).toBeGreaterThanOrEqual(104);
        expect(box?.top ?? Number.NaN).toBeLessThan(104 + AppearanceFixture.toPixels(1));
      });

  const picture = { media: "Image", mediaAddress: "https://example.com/dot.png" };
  const cases: readonly (readonly [string, JsonObject, readonly string[]])[] = [
    ["a link", { link: "https://example.com/next", actions: ["SelectAll", "Inspect"] }, ["Copy link address", "Inspect"]],
    ["a picture that is a link", { link: "https://example.com/next", ...picture, actions: ["SelectAll", "SaveImage", "CopyImage"] }, ["Copy link address", "Save picture…", "Copy picture", "Copy picture address"]],
    ["a picture with no address of its own", { media: "Image", mediaAddress: "data:image/png;base64,aaaa", actions: ["SaveImage", "CopyImage"] }, ["Save picture…", "Copy picture"]],
    ["a drawing", { media: "Canvas", actions: ["CopyImage"] }, ["Copy picture"]],
    ["selected text", { selection: "words", actions: ["Copy", "SelectAll"] }, ["Copy"]],
    ["a field with a misspelled word", { isEditable: true, word: "wrold", suggestions: ["world", "wold"], actions: ["Undo", "Cut", "Copy", "Paste", "PasteAndMatchStyle", "Delete", "SelectAll", "ReplaceMisspelling", "AddToDictionary"] },
      ["world", "wold", "Add to dictionary", "Cut", "Copy", "Paste", "Paste as plain text", "Select all"]],
    ["an empty field", { isEditable: true, actions: ["Paste"] }, ["Paste"]],
    ["a video", { media: "Video", mediaAddress: "https://example.com/film.mp4", actions: ["PlayMedia", "MuteMedia", "LoopMedia", "HideMediaControls", "OpenPictureInPicture"] },
      ["Play", "Mute", "Loop", "Hide controls", "Picture in picture", "Copy video address"]],
    ["a sound", { media: "Audio", mediaAddress: "https://example.com/tone.wav", actions: ["PauseMedia", "UnmuteMedia", "StopLoopingMedia", "ShowMediaControls"] }, ["Pause", "Unmute", "Stop looping", "Show controls", "Copy sound address"]],
    ["the plain page", { actions: ["SelectAll"] }, ["Copy page address"]],
    ["the plain page of a view with developer tools", { actions: ["SelectAll", "Inspect"] }, ["Copy page address", "Inspect"]],
    ["a link no app opens", { link: "javascript:void 0" }, []]
  ];
  for (const [name, asks, expected] of cases)
    it(`offers on ${name} only what can be done there`, async () => {
      await askAsync(asks);

      expect(labels()).toEqual(expected);
      expect(rows().every(t => t.getAttribute("aria-disabled") !== "true")).toBe(true);
    });

  it("shows only the rows of the module that owns the view, in its submenus too, without a disabled one, and never asks another module's", async () => {
    await askAsync({ link: "https://example.com/next", ...picture, selection: "words" });
    const shown = [rows("notes").map(t => t.dataset["command"] ?? t.dataset["submenu"]), rows("tasks").length];
    rows("notes")[1]?.click();
    await settledAsync();
    const nested = [...document.querySelectorAll<HTMLElement>(".cdk-overlay-container nol-menu[data-place=\"notes.more\"] .nol-place-menu-item")].map(t => t.dataset["command"]);
    await pressAsync("notes.look");

    expect(shown).toEqual([["notes.look", "notes.more"], 0]);
    expect(nested).toEqual(["notes.look"]);
    expect([asked.includes("notes"), asked.includes("tasks")]).toEqual([true, false]);
    expect(pressed).toEqual([{
      view: handle.id, page, link: "https://example.com/next", media: "Image", mediaAddress: "https://example.com/dot.png", selection: "words", isEditable: false, menuNumber: 1
    }]);
  });

  const line = "-";
  const parted: readonly (readonly [string, JsonObject, readonly string[]])[] = [
    ["a link", { link: "https://example.com/next" }, ["Open link", "Copy link address"]],
    ["a picture that is a link", { link: "https://example.com/next", ...picture, actions: ["SaveImage", "CopyImage"] },
      ["Open link", "Copy link address", line, "Open picture", "Save picture…", "Copy picture", "Copy picture address"]],
    ["selected text", { selection: "words", actions: ["Copy"] }, ["Copy", "Find"]],
    ["a field with a misspelled word", { isEditable: true, word: "wrold", suggestions: ["world"], selection: "wrold", actions: ["Cut", "Copy", "Paste", "SelectAll", "ReplaceMisspelling", "AddToDictionary"] },
      ["world", "Add to dictionary", line, "Cut", "Copy", "Paste", "Select all", "Find"]],
    ["a video", { media: "Video", mediaAddress: "https://example.com/film.mp4", actions: ["PlayMedia"] }, ["Play", "Copy video address"]],
    ["the plain page", {}, ["Reload", "Copy page address"]],
    ["the plain page of a view with developer tools", { actions: ["Inspect"] }, ["Reload", "Copy page address", line, "Inspect"]]
  ];
  for (const [name, asks, expected] of parted)
    it(`draws a line on ${name} only between two different things, never between Desktop's rows and the module's`, async () => {
      const command = (id: string, title: string, applies: (context: string) => boolean): CommandContribution =>
        new CommandContribution(id, title, null, null, () => Promise.resolve(null), () => true, null, t => applies(JSON.stringify(t)));
      TestBed.inject(CommandService).setCommands([
        command("notes.openLink", "Open link", t => t.includes("\"link\"")),
        command("notes.openPicture", "Open picture", t => t.includes("\"Image\"")),
        command("notes.find", "Find", t => t.includes("\"selection\"")),
        command("notes.reload", "Reload", t => !/"link"|"media"|"selection"|"isEditable":true/u.test(t))
      ]);
      await askAsync(asks);

      expect([...menu()?.querySelectorAll<HTMLElement>("nol-menu-separator, .nol-menu-item-label") ?? []].map(t => t.matches("nol-menu-separator") ? line : t.textContent)).toEqual(expected);
    });

  it("gives a module no address that Desktop wouldn't open", async () => {
    await askAsync({ page: "file:///home/ada/notes.html", link: "javascript:void 0", media: "Image", mediaAddress: "data:image/png;base64,aaaa", isEditable: true });
    await pressAsync("notes.look");

    expect(pressed).toEqual([{ view: handle.id, media: "Image", isEditable: true, menuNumber: 1 }]);
  });

  it("shows the note of the module that owns the view, and none of another module", async () => {
    TestBed.inject(MenuService).provideGroup("notes.pageNote", () => [MenuItem.ofNote("No older notes")]);
    TestBed.inject(MenuService).provideGroup("tasks.pageNote", () => [MenuItem.ofNote("No older tasks")]);
    await askAsync();

    expect([...menu()?.querySelectorAll("nol-menu-note") ?? []].map(t => t.textContent)).toEqual(["No older notes"]);
  });

  it.each([
    ["the note of the group before its own goes", "notes.leading", true],
    ["a note comes in the group before its own", "notes.leading", false],
    ["the note of the group after its own goes", "notes.trailing", true],
    ["a note comes in the group after its own", "notes.trailing", false]
  ])("keeps the focus on the same command, which Enter runs, when %s", async (_change, group, isShown) => {
    const ran: string[] = [];
    const isNoted = signal(isShown);
    TestBed.inject(CommandService).setCommands(["notes.first", "notes.second"].map(t => new CommandContribution(t, t, null, null, () => {
      ran.push(t);
      return Promise.resolve(null);
    })));
    TestBed.inject(MenuService).provideGroup(group, () => isNoted() ? [MenuItem.ofNote("Loading…")] : []);
    await askAsync();
    menu()?.querySelector<HTMLElement>("[data-command=\"notes.second\"]")?.focus();
    const start = document.activeElement?.getAttribute("data-command");
    isNoted.set(!isShown);
    await settledAsync();
    const focused = document.activeElement?.getAttribute("data-command");
    const notes = menu()?.querySelectorAll("nol-menu-note").length;
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true, cancelable: true }));
    await settledAsync();

    expect([start, focused]).toEqual(["notes.second", "notes.second"]);
    expect(notes).toBe(isShown ? 0 : 1);
    expect(ran).toEqual(["notes.second"]);
  });

  it("opens no menu when nothing can be done", async () => {
    TestBed.inject(MenuService).setActiveModules([]);
    await askAsync({ page: "about:blank" });

    expect(menu()).toBeNull();
  });

  it("gives the view the focus, then runs the action of that menu, and only once", async () => {
    await askAsync({ isEditable: true, word: "wrold", suggestions: ["world"], actions: ["Paste", "ReplaceMisspelling", "AddToDictionary"] });
    const focused: boolean[] = [];
    const calls: string[] = [];
    vi.spyOn(bridge, "actOnWebViewMenu").mockImplementation((...call) => {
      focused.push(document.activeElement === handle.guest);
      calls.push(call.join(" "));
      return Promise.resolve(true);
    });
    const commands = TestBed.inject(CommandService);
    await commands.runAsync("desktop.pasteInPage", { view: handle.id, menuNumber: 7 });
    await commands.runAsync("desktop.pasteInPage", { view: handle.id });
    const early = focused.length;
    await pressAsync("desktop.replacePageWord");
    await commands.runAsync("desktop.pasteInPage", { view: handle.id, menuNumber: 1 });

    expect([early, calls, focused, menu()]).toEqual([0, [`notes ${handle.id} 1 ReplaceMisspelling world`], [true], null]);
  });

  it("leaves the focus in the view after an action of the menu while the module's own input to the page is open", async () => {
    await askAsync({ isEditable: true, actions: ["Paste"] });
    vi.spyOn(bridge, "actOnWebViewMenu").mockResolvedValue(true);

    bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.Start });
    await TestBed.inject(CommandService).runAsync("desktop.pasteInPage", { view: handle.id, menuNumber: 1 });
    bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: WebViewInputKind.End });

    expect(document.activeElement).toBe(handle.guest);
  });

  it("asks for the focus back in the menu's field once the menu closes, unless the page was pressed or the focus went elsewhere", async () => {
    const left = (): readonly string[] => bridge.webViewCalls.filter(t => t.startsWith("leave"));
    const field: JsonObject = { isEditable: true, actions: ["Paste"] };
    const closeAsync = async (): Promise<void> => {
      document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true }));
      await settledAsync();
    };
    await askAsync({ ...field, isKeyboard: true });
    const early = left();
    await closeAsync();
    const closed = [left(), menu()];
    await askAsync({ isKeyboard: true });
    await closeAsync();
    await askAsync(field);
    const watch = Number(bridge.webViewCalls.filter(t => t.startsWith("dismissal")).at(-1)?.split(" ").at(-1));
    bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: "Dismissed", dismissal: { watch, reason: "Click" } });
    await settledAsync();
    const pressedPage = menu();
    const pages = TestBed.inject(PageMenuService);
    const shown = pages.shown();
    handle.guest.blur();
    await (Object.isNull(shown) ? Promise.reject(new Error("no menu")) : pages.leaveAsync(shown));

    expect([early, closed, pressedPage]).toEqual([[], [[`leave menu notes ${handle.id} 1`], null], null]);
    expect(left()).toEqual([`leave menu notes ${handle.id} 1`]);
  });

  it("closes once a box of the page shows, which takes the menu's focus without giving it to the page", async () => {
    await askAsync({ isEditable: true, isKeyboard: true, actions: ["Paste"] });
    const before = [Object.isNull(menu()), menu()?.contains(document.activeElement)];
    const focus = vi.spyOn(handle.guest, "focus");
    bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: "Box", box: { id: 1, kind: "Confirm", host: "example.com", text: "Go on?", preset: "", offersStop: false } });
    await settledAsync();

    expect([before, menu(), document.activeElement?.getAttribute("data-nol-page-box")]).toEqual([[false, true], null, "Accept"]);
    expect([focus.mock.calls, bridge.webViewCalls.filter(t => t.startsWith("leave"))]).toEqual([[], []]);
  });

  it("runs a row's command once the menu is closed and the view has the focus back, then asks for the focus in the menu's field", async () => {
    let answer: (isInFront: boolean) => void = () => undefined;
    bridge.inFront = new Promise<boolean>(resolve => {
      answer = resolve;
    });
    await askAsync({ isEditable: true, actions: ["Paste"] });
    await pressAsync("desktop.pasteInPage");
    const early = [menu(), document.activeElement === handle.guest, [...bridge.webViewCalls].filter(t => t.includes("menu "))];
    answer(true);
    await vi.waitFor(() => expect(bridge.webViewCalls.filter(t => t.includes("menu "))).toHaveLength(2));

    expect([early, bridge.webViewCalls.filter(t => t.includes("menu "))]).toEqual([[null, true, []], [`menu notes ${handle.id} 1 Paste none`, `leave menu notes ${handle.id} 1`]]);
  });

  it("asks for the focus back in a menu's field when it closes without a choice, also after a row of an earlier menu was pressed", async () => {
    await askAsync({ isEditable: true, actions: ["Paste"] });
    await pressAsync("desktop.pasteInPage");
    await vi.waitFor(() => expect(bridge.webViewCalls.filter(t => t.startsWith("leave"))).toHaveLength(1));
    await askAsync({ isEditable: true, isKeyboard: true, actions: ["Paste"] });
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true }));
    await settledAsync();

    expect(bridge.webViewCalls.filter(t => t.startsWith("leave"))).toHaveLength(2);
  });

  it("copies an address with the press of its row", async () => {
    await askAsync();
    const before = [...bridge.copied];
    await pressAsync("desktop.copyPageAddress");

    expect([before, bridge.copied, errors]).toEqual([[], [page], []]);
  });

  it("copies nothing for an earlier menu, another view or an address the menu doesn't have", async () => {
    const pages = TestBed.inject(PageMenuService);
    await askAsync();
    await pages.copyAddressAsync({ view: handle.id, menuNumber: 7 }, PageAddress.Page);
    await pages.copyAddressAsync({ view: "another", menuNumber: 1 }, PageAddress.Page);
    const spelling = pages.suggestionsFor({ view: "another" }).length;
    await pages.copyAddressAsync({ view: handle.id, menuNumber: 1 }, PageAddress.Link);

    expect([bridge.copied, spelling, pages.shown()]).toEqual([[], 1, null]);
  });

  it("does nothing for a row pressed as its menu ends", async () => {
    await askAsync();
    const row = rows()[0];
    bridge.publishWebViewInput({ module: "notes", view: handle.id, kind: "MenuEnded" });
    row?.click();
    await settledAsync();

    expect([row?.dataset["command"], bridge.copied, menu(), errors]).toEqual(["desktop.copyPageAddress", [], null, []]);
  });

  it("opens with its first row focused when the keyboard asked for it", async () => {
    await askAsync({ isKeyboard: true });

    expect(menu()?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.textContent).toContain("Copy page address");
  });

  it("shows the last menu asked for, and closes once that menu ends, the page is pressed, the window is left or the view closes", async () => {
    const input = (kind: string, more: JsonObject = {}): void => bridge.publishWebViewInput({ module: "notes", view: handle.id, kind, ...more });
    const seen: number[] = [];
    const lookAsync = async (): Promise<void> => {
      await settledAsync();
      seen.push(document.querySelectorAll(".cdk-overlay-container nol-menu").length);
    };
    await askAsync();
    await askAsync({ link: "https://example.com/next" });
    const last = labels();
    await lookAsync();
    input("MenuEnded");
    await lookAsync();
    input("MenuEnded");
    await askAsync();
    await lookAsync();
    bridge.changeInFront(true);
    await lookAsync();
    bridge.changeInFront(false);
    await lookAsync();
    await askAsync();
    const watch = Number(bridge.webViewCalls.filter(t => t.startsWith("dismissal")).at(-1)?.split(" ").at(-1));
    input("Dismissed", { dismissal: { watch, reason: "Click" } });
    await lookAsync();
    await askAsync();
    const { id } = handle;
    handle.close();
    await lookAsync();

    expect(last).toEqual(["Copy link address"]);
    expect(seen).toEqual([1, 0, 1, 1, 0, 0, 0]);
    expect(TestBed.inject(PageMenuService).offersAddress({ view: id }, PageAddress.Page)).toBe(false);
  });

  it("stays open in the layer over a native view as the layer takes the focus from the page, and closes once the window is left, also before the layer got the focus", async () => {
    const lookAsync = await coverAsync();
    const seen: (readonly [number, number])[] = [];

    await askAsync();
    window.dispatchEvent(new Event("blur"));
    seen.push(await lookAsync());
    bridge.changeInFront(false);
    seen.push(await lookAsync());
    bridge.changeInFront(true);
    seen.push(await lookAsync());

    expect(seen).toEqual([[1, 0], [0, 0], [0, 0]]);
  });

  for (const isCovered of [true, false])
    it(`never opens ${isCovered ? "in the layer" : "in the page"} once the window is left before the menu shows, also with another menu open, and a new right click opens one`, async () => {
      const lookAsync = isCovered ? await coverAsync() : async (): Promise<readonly [number, number]> => {
        await settledAsync();
        return [0, document.querySelectorAll(".cdk-overlay-container nol-menu").length];
      };
      const shown: readonly [number, number] = isCovered ? [1, 0] : [0, 1];
      const seen: (readonly [number, number])[] = [];
      const leaveAsync = async (): Promise<void> => {
        bridge.changeInFront(false);
        seen.push(await lookAsync());
        bridge.changeInFront(true);
        seen.push(await lookAsync());
      };

      await leaveAsync();
      publish();
      await leaveAsync();
      publish();
      seen.push(await lookAsync());
      publish();
      await leaveAsync();
      publish();
      seen.push(await lookAsync());

      expect(seen).toEqual([[0, 0], [0, 0], [0, 0], [0, 0], shown, [0, 0], [0, 0], shown]);
    });

  it("lets the field's menu go when the window is left before the menu shows", async () => {
    handle.guest.focus();
    publish({ isEditable: true, actions: ["Paste"] });
    bridge.changeInFront(false);
    await settledAsync();

    expect(menu()).toBeNull();
    expect(bridge.webViewCalls.filter(t => t.startsWith("leave"))).toEqual([`leave menu notes ${handle.id} ${number}`]);
  });
});
