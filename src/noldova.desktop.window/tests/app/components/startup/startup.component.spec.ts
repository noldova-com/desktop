/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { TooltipDirective } from "@noldova/ui.components.angular";

import { StartupComponent } from "../../../../src/app/components/startup/startup.component";
import { ProductName } from "../../../../src/app/models/product-name";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";
import { DomFixture } from "../../../fixtures/dom.fixture";

describe("StartupComponent", () => {
  let bridge: PreloadBridgeFixture;

  beforeEach(() => {
    AppearanceFixture.apply();
    bridge = PreloadBridgeFixture.install();
  });

  afterEach(() => {
    AppearanceFixture.reset();
    PreloadBridgeFixture.remove();
  });

  async function renderAsync(kind: string, details: readonly string[]): Promise<ComponentFixture<StartupComponent>> {
    bridge.startup = { kind, details };
    const fixture = TestBed.createComponent(StartupComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  function texts(fixture: ComponentFixture<StartupComponent>, selector: string): string[] {
    return [...DomFixture.host(fixture).querySelectorAll(selector)].map(t => t.textContent?.trim() ?? String.empty);
  }

  function buttons(fixture: ComponentFixture<StartupComponent>): HTMLButtonElement[] {
    return [...DomFixture.host(fixture).querySelectorAll("button")];
  }

  it("announces the current database operation while connecting", async () => {
    const fixture = await renderAsync("Connecting", ["Checking the copy of your data", "3 min"]);
    expect(texts(fixture, "h1")).toEqual(["Checking the copy of your data · 3 min"]);
    expect(texts(fixture, "p")).toEqual(["This can take several minutes."]);
    expect(buttons(fixture)).toEqual([]);
  });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes)
      it(`holds the card still when the explanation changes in ${theme.id} and ${mode}`, async () => {
        AppearanceFixture.apply(theme, mode);
        const explanation = "This happens once after an update. Your chats and settings are kept.";
        const title = "Updating your data";
        const fixture = await renderAsync("Connecting", [title, "2 s", String.empty, explanation]);
        const host = DomFixture.host(fixture);
        const card = DomFixture.one(host, "section");
        const detail = DomFixture.one(host, "p");
        const heading = DomFixture.one(host, "h1");
        const geometry = (): number[] => [card, heading, detail].flatMap(element => {
          const { x, y, width, height } = element.getBoundingClientRect();
          return [x, y, width, height];
        });
        expect(texts(fixture, "p")).toEqual(["This can take several minutes."]);
        const before = geometry();
        bridge.publishStartup({ kind: "Connecting", details: [title, "3 s", explanation] });
        await fixture.whenStable();
        fixture.detectChanges();
        expect(texts(fixture, "p")).toEqual([explanation]);
        expect(geometry()).toEqual(before);
        expect(detail.scrollWidth).toBeLessThanOrEqual(detail.clientWidth);
        expect(detail.scrollHeight).toBeLessThanOrEqual(detail.clientHeight);
        bridge.publishStartup({ kind: "Connecting", details: ["Checking the copy of your data", "0 s"] });
        await fixture.whenStable();
        fixture.detectChanges();
        expect(texts(fixture, "p")).toEqual(["This can take several minutes."]);
      });

  it("updates elapsed time without changing the announced operation", async () => {
    const fixture = await renderAsync("Connecting", ["Checking the copy of your data", "12 s"]);
    const title = DomFixture.one(DomFixture.host(fixture), "h1");
    const time = DomFixture.one(title, "[aria-hidden=true]");
    const operation = title.firstChild;
    expect(operation?.textContent).toBe("Checking the copy of your data");
    expect(time.textContent).toContain("12 s");
    bridge.publishStartup({ kind: "Connecting", details: ["Checking the copy of your data", "13 s"] });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(title.firstChild).toBe(operation);
    expect(operation?.textContent).toBe("Checking the copy of your data");
    expect(time.textContent).toContain("13 s");
  });

  it("says Noldova Desktop Sample is starting while it connects, as a polite status", async () => {
    const fixture = await renderAsync("Connecting", []);
    const card = DomFixture.host(fixture).querySelector(".nol-startup-card");

    expect(texts(fixture, "p")).toEqual(["Starting Noldova Desktop Sample…"]);
    expect(card?.getAttribute("role")).toBe("status");
    expect(card?.getAttribute("aria-live")).toBe("polite");
    expect(buttons(fixture)).toEqual([]);
  });

  it("names the app by the name it started the window with while it starts", async () => {
    const started = ProductName.current;
    ProductName.use("Example Product");
    try {
      const fixture = await renderAsync("Connecting", []);

      expect(texts(fixture, "p")).toEqual(["Starting Example Product…"]);
    }
    finally {
      ProductName.use(started);
    }
  });

  it("explains data from before the shell and moves it aside on request", async () => {
    const fixture = await renderAsync("PreShellData", ["/home/person/.noldova/desktop"]);

    expect(texts(fixture, "h1")).toEqual(["Data from an earlier Noldova Desktop Sample"]);
    expect(texts(fixture, "p")[0]).toBe("/home/person/.noldova/desktop");
    expect(texts(fixture, "p")[1]).toContain("changes and deletes nothing");
    expect(texts(fixture, "button")).toEqual(["Move aside"]);
    buttons(fixture)[0]?.click();
    fixture.detectChanges();

    expect(buttons(fixture)[0]?.disabled).toBe(true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(buttons(fixture)[0]?.disabled).toBe(false);
    expect(bridge.actions).toEqual(["moveAside"]);
  });

  it("lists an older build's work and offers to wait for it or stop it", async () => {
    const fixture = await renderAsync("WorkInProgress", ["A reply", "A command"]);

    expect(texts(fixture, "h1")).toEqual(["An older Noldova Desktop Sample is still working"]);
    expect(texts(fixture, "li")).toEqual(["A reply", "A command"]);
    expect(texts(fixture, "button")).toEqual(["Wait for it", "Stop the work"]);
    expect(buttons(fixture)[1]?.classList.contains("nol-button-secondary")).toBe(true);
    buttons(fixture)[0]?.click();
    await fixture.whenStable();
    buttons(fixture)[1]?.click();
    await fixture.whenStable();

    expect(bridge.actions).toEqual(["wait", "stopWork"]);
  });

  it("names a runtime that doesn't answer and offers to end it or leave it", async () => {
    const fixture = await renderAsync("LeftoverRuntime", ["Process 4100", "/opt/sample/sample"]);

    expect(texts(fixture, "h1")).toEqual(["Noldova Desktop Sample is still running in the background and doesn't answer"]);
    expect(texts(fixture, "p")).toEqual(["Process 4100", "Ending it also stops what it was still doing. Cancel leaves it running."]);
    expect(texts(fixture, "button")).toEqual(["End it and open", "Cancel"]);
    expect(buttons(fixture)[1]?.classList.contains("nol-button-secondary")).toBe(true);
    buttons(fixture)[0]?.click();
    await fixture.whenStable();
    buttons(fixture)[1]?.click();
    await fixture.whenStable();

    expect(bridge.actions).toEqual(["endLeftover", "cancel"]);
  });

  it.each([
    ["KeyFolderNotPrivate", "Other accounts on this computer could read what's in it. Move the folder back to its usual place, or to a disk that keeps files private. Then open Noldova Desktop Sample again."],
    ["KeyFolderOfAnotherAccount", "This folder belongs to another account on this computer. Make your account its owner, then open Noldova Desktop Sample again."]
  ])("names the folder, says what to do and offers to show it in the state %s", async (kind, text) => {
    const fixture = await renderAsync(kind, ["/Volumes/Shared/data"]);

    expect(texts(fixture, "h1")).toEqual(["Noldova Desktop Sample can't keep this folder private"]);
    expect(texts(fixture, "p")).toEqual(["/Volumes/Shared/data", text]);
    expect(texts(fixture, "button")).toEqual(["Show folder"]);
    buttons(fixture)[0]?.click();
    await fixture.whenStable();

    expect(bridge.actions).toEqual(["showFolder"]);
  });

  it("shows the program's full path only in the process's tooltip", async () => {
    const fixture = await renderAsync("LeftoverRuntime", ["Process 4100 (sample-2)", "/opt/sample/sample-2"]);
    const directive = fixture.debugElement.query(By.directive(TooltipDirective)).injector.get(TooltipDirective);

    directive.show();
    await fixture.whenStable();
    const shown = document.querySelector(".cdk-overlay-container nol-tooltip")?.textContent?.trim();
    directive.hide();

    expect(shown).toBe("/opt/sample/sample-2");
    expect(DomFixture.host(fixture).textContent).not.toContain("/opt");
  });

  it("says to restart the computer when the runtime can't be confirmed", async () => {
    const fixture = await renderAsync("LeftoverRuntime", []);

    expect(texts(fixture, "p")).toEqual(["Restart the computer, then open the app again. If you can't restart now, try again later. It may still finish by itself."]);
    expect(buttons(fixture)).toEqual([]);
  });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes)
      it(`keeps a long program name and both buttons inside the card in ${theme.id} and ${mode}`, async () => {
        AppearanceFixture.apply(theme, mode);
        const fixture = await renderAsync("LeftoverRuntime", [`Process 4100 (${"Sample".repeat(20)})`, "/opt/sample"]);
        const host = DomFixture.host(fixture);
        const card = DomFixture.one(host, "section").getBoundingClientRect();

        for (const element of host.querySelectorAll("h1, p, button")) {
          const { left, right, top, bottom } = element.getBoundingClientRect();
          expect([left >= card.left, right <= card.right, top >= card.top, bottom <= card.bottom, element.scrollWidth <= element.clientWidth]).toEqual([true, true, true, true, true]);
        }
        const [end, cancel] = buttons(fixture).map(t => t.getBoundingClientRect());
        expect(end?.top).toBe(cancel?.top);
        expect(end?.height).toBe(cancel?.height);
      });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes)
      it(`keeps a long folder path and its button inside the card in ${theme.id} and ${mode}`, async () => {
        AppearanceFixture.apply(theme, mode);
        const fixture = await renderAsync("KeyFolderNotPrivate", [`/Volumes/Shared/${"Sample".repeat(20)}/data`]);
        const host = DomFixture.host(fixture);
        const card = DomFixture.one(host, "section").getBoundingClientRect();

        for (const element of host.querySelectorAll("h1, p, button")) {
          const { left, right, top, bottom } = element.getBoundingClientRect();
          expect([left >= card.left, right <= card.right, top >= card.top, bottom <= card.bottom, element.scrollWidth <= element.clientWidth]).toEqual([true, true, true, true, true]);
        }
      });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes)
      it(`moves nothing when the start says that an earlier app is still closing in ${theme.id} and ${mode}`, async () => {
        AppearanceFixture.apply(theme, mode);
        const fixture = await renderAsync("Connecting", []);
        const host = DomFixture.host(fixture);
        const measure = (): readonly number[] => {
          const card = DomFixture.one(host, "section").getBoundingClientRect();
          const line = document.createRange();
          line.selectNodeContents(DomFixture.one(host, "p span"));
          const first = line.getClientRects()[0];
          return [card.top, card.height, card.left, card.width, first?.top ?? 0, first?.left ?? 0];
        };
        const before = measure();
        expect(texts(fixture, "p")).toEqual(["Starting Noldova Desktop Sample…"]);

        bridge.publishStartup({ kind: "Closing", details: [] });
        await fixture.whenStable();
        fixture.detectChanges();

        expect(texts(fixture, "p")).toEqual(["Noldova Desktop Sample is still closing. It opens as soon as that's done."]);
        expect(measure()).toEqual(before);
        expect(buttons(fixture)).toEqual([]);
      });

  it("shows the work it waits for", async () => {
    const fixture = await renderAsync("WaitingForWork", ["A reply"]);

    expect(texts(fixture, "h1")).toEqual(["Waiting for the older Noldova Desktop Sample"]);
    expect(texts(fixture, "li")).toEqual(["A reply"]);
    expect(buttons(fixture)).toEqual([]);
  });

  it("says which version it installs while it saves the work and closes, without actions", async () => {
    const fixture = await renderAsync("Updating", ["0.3.0"]);

    expect(texts(fixture, "h1")).toEqual(["Installing Noldova Desktop Sample 0.3.0"]);
    expect(texts(fixture, "p")).toEqual(["Saving your work and closing Noldova Desktop Sample"]);
    expect(buttons(fixture)).toEqual([]);
  });

  it("leaves the version out of the title when the main process gives none", async () => {
    const fixture = await renderAsync("Updating", []);

    expect(texts(fixture, "h1")).toEqual(["Installing Noldova Desktop Sample"]);
  });

  it("names the newer build that is running", async () => {
    const fixture = await renderAsync("NewerBuild", ["2.0.0"]);

    expect(texts(fixture, "h1")).toEqual(["A newer Noldova Desktop Sample is running"]);
    expect(texts(fixture, "p")).toEqual(["Noldova Desktop Sample 2.0.0 is using this data folder. Use that Noldova Desktop Sample instead."]);
  });

  it("shows why Noldova Desktop Sample could not start and offers to try again", async () => {
    const fixture = await renderAsync("Failed", ["The runtime did not start in time."]);

    expect(texts(fixture, "h1")).toEqual(["Noldova Desktop Sample could not start"]);
    expect(texts(fixture, "p")).toEqual(["The runtime did not start in time."]);
    buttons(fixture)[0]?.click();
    await fixture.whenStable();

    expect(bridge.actions).toEqual(["retry"]);
  });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes)
      it(`keeps the verification message aligned inside the ${theme.id} card in ${mode} mode`, async () => {
        AppearanceFixture.apply(theme, mode);
        const fixture = await renderAsync("Connecting", ["Checking the copy of your data", "3 min"]);
        const root = DomFixture.host(fixture);
        const card = DomFixture.one(root, ".nol-startup-card");
        const title = DomFixture.one(root, "h1");
        const detail = DomFixture.one(root, ".nol-startup-detail");
        expect(title.textContent).toContain("3 min");
        const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
        for (const width of [20, 40]) {
          root.style.width = `${width}rem`;
          const heading = title.getBoundingClientRect();
          const message = detail.getBoundingClientRect();
          expect(heading.left / rem).toBeCloseTo(message.left / rem);
          expect(heading.right / rem).toBeCloseTo(message.right / rem);
          expect(message.top).toBeGreaterThan(heading.bottom);
          expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
          expect(card.getBoundingClientRect().width / rem).toBeLessThanOrEqual(width);
        }
      });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes)
      it(`draws its card from the ${theme.id} theme in ${mode} mode`, async () => {
        AppearanceFixture.apply(theme, mode);
        const fixture = await renderAsync("Failed", ["The runtime did not start in time."]);
        const root = DomFixture.host(fixture);
        const card = getComputedStyle(root.querySelector(".nol-startup-card") ?? root);
        const title = getComputedStyle(root.querySelector("h1") ?? root);
        const detail = getComputedStyle(root.querySelector(".nol-startup-detail") ?? root);

        expect(card.backgroundColor).toBe(AppearanceFixture.readColor(theme, mode, "panel"));
        expect(card.borderTopColor).toBe(AppearanceFixture.readColor(theme, mode, "card-border"));
        expect(card.color).toBe(AppearanceFixture.readColor(theme, mode, "text"));
        expect(detail.color).toBe(AppearanceFixture.readColor(theme, mode, "text-muted"));
        expect(title.fontWeight).toBe(title.getPropertyValue("--nol-weight-emphasis").trim());
        AppearanceFixture.expectLook(card.borderTopLeftRadius, theme, "radius-large", "border-top-left-radius");
        AppearanceFixture.expectLook(card.paddingTop, theme, "space-6", "padding-top");
      });

  it("fits a narrow window and wraps a long path within the card", async () => {
    const fixture = await renderAsync("PreShellData", ["/".repeat(400)]);
    const root = DomFixture.host(fixture);
    root.style.width = "200px";
    const card = root.querySelector<HTMLElement>(".nol-startup-card") ?? root;

    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    expect(card.getBoundingClientRect().width).toBeLessThanOrEqual(200);
  });
});
