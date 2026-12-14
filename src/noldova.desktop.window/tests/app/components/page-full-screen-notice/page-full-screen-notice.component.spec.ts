/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type WritableSignal, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";

import { AppearanceFixture } from "@noldova/ui.components.angular/testing";

import { PageFullScreenNoticeComponent } from "../../../../src/app/components/page-full-screen-notice/page-full-screen-notice.component";
import { FullScreenPage } from "../../../../src/app/models/full-screen-page";
import { WebViewService } from "../../../../src/app/services/web-view.service";
import { DomFixture } from "../../../fixtures/dom.fixture";

describe("PageFullScreenNoticeComponent", () => {
  let page: WritableSignal<FullScreenPage | null>;
  let fixture: ComponentFixture<PageFullScreenNoticeComponent>;
  let host: HTMLElement;

  beforeEach(async () => {
    page = signal(null);
    TestBed.configureTestingModule({ providers: [{ provide: WebViewService, useValue: { fullScreenPage: page } }] });
    fixture = TestBed.createComponent(PageFullScreenNoticeComponent);
    host = DomFixture.host(fixture);
    await fixture.whenStable();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    AppearanceFixture.reset();
  });

  function enter(site: string = "video.example.com"): void {
    page.set(new FullScreenPage("1", site));
    fixture.detectChanges();
  }

  function pass(milliseconds: number): void {
    vi.advanceTimersByTime(milliseconds);
    fixture.detectChanges();
  }

  function notice(): string | null {
    return host.querySelector(".nol-page-full-screen-notice")?.textContent.replace(/\s+/g, " ").trim() ?? null;
  }

  it("shows nothing and stands over nothing while no page is full screen", () => {
    document.dispatchEvent(new Event("fullscreenchange"));
    fixture.detectChanges();

    expect([notice(), host.matches(":popover-open")]).toEqual([null, false]);
  });

  it("names the site and how to leave over the window for five seconds, to a screen reader too, and takes it away as the page leaves", () => {
    enter();
    const status = host.querySelector("[role=status]");
    const entered = [notice(), host.matches(":popover-open"), status?.contains(host.querySelector(".nol-page-full-screen-notice"))];
    pass(4999);
    const late = notice();
    pass(1);
    const gone = [notice(), host.matches(":popover-open")];
    enter("example.net");
    const again = notice();
    page.set(null);
    fixture.detectChanges();

    expect(entered).toEqual([expect.stringMatching(/^video\.example\.com ?Press Esc to exit full screen$/), true, true]);
    expect(late).toBe(entered[0]);
    expect(gone).toEqual([null, true]);
    expect(again).toContain("example.net");
    expect([notice(), host.matches(":popover-open")]).toEqual([null, false]);
  });

  it("shows again for five seconds each time the page is told of again, and takes no pointer from what is under it", () => {
    enter();
    const under = [1, 40].map(t => document.elementFromPoint(innerWidth / 2, t));
    pass(5000);
    const gone = notice();
    enter();
    const shown = notice();
    pass(5000);

    expect(under.some(t => host.contains(t))).toBe(false);
    expect([gone, notice()]).toEqual([null, null]);
    expect(shown).toContain("Press Esc to exit full screen");
  });

  it("is raised over an element that went full screen after it", () => {
    enter();
    const raised: string[] = [];
    host.addEventListener("beforetoggle", t => raised.push(t.newState));

    document.dispatchEvent(new Event("fullscreenchange"));

    expect(raised).toEqual(["closed", "open"]);
    expect(host.matches(":popover-open")).toBe(true);
  });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes)
      it(`keeps a long site inside the window, on the notification's own colors, in the ${theme.id} theme in ${mode} mode`, () => {
        AppearanceFixture.apply(theme, mode);
        enter(`${"long-name.".repeat(40)}example.com`);
        const card = host.querySelector(".nol-page-full-screen-notice");
        const box = card?.getBoundingClientRect();

        expect(box?.left).toBeGreaterThanOrEqual(0);
        expect(box?.right).toBeLessThanOrEqual(innerWidth);
        expect(card?.scrollWidth).toBe(card?.clientWidth);
        expect(card === null ? null : getComputedStyle(card).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
      });
});
