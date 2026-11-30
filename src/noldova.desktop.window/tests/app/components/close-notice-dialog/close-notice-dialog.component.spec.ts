/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Dialog } from "@angular/cdk/dialog";
import { TestBed } from "@angular/core/testing";

import { CloseNoticeDialogComponent } from "../../../../src/app/components/close-notice-dialog/close-notice-dialog.component";
import { Layout } from "../../../../src/app/models/layout/layout";
import { CloseCheckService } from "../../../../src/app/services/close-check.service";
import { TabLabelService } from "../../../../src/app/services/tab-label.service";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { LayoutFixture } from "../../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../../fixtures/layout-service.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";

describe("CloseNoticeDialogComponent", () => {
  const { plan } = LayoutFixture;
  const registry = LayoutFixture.createRegistry();
  let service: CloseCheckService;

  beforeEach(async () => {
    PreloadBridgeFixture.install();
    await LayoutServiceFixture.prepareAsync(registry, Layout.createDefault(registry).openDocument(plan));
    TestBed.inject(TabLabelService).setTitle(plan, "Plan");
    service = TestBed.inject(CloseCheckService);
    service.register("notes.note", () => new Promise<boolean>(() => undefined));
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(Dialog).closeAll();
    PreloadBridgeFixture.remove();
  });

  async function showAsync(): Promise<void> {
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(10000);
    vi.useRealTimers();
    TestBed.tick();
    await vi.waitFor(() => expect(document.querySelector("[data-nol-close-notice=KeepOpen]")).not.toBeNull());
  }

  function texts(selector: string): string[] {
    return [...document.querySelectorAll(selector)].map(t => t.textContent?.trim() ?? String.empty);
  }

  it("shows nothing while no notice is up", () => {
    const fixture = TestBed.createComponent(CloseNoticeDialogComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector("button")).toBeNull();
  });

  it("names the document, says what closing anyway risks, focuses Keep open and lets the window close from Close anyway", async () => {
    vi.useFakeTimers();
    const canClose = service.confirmWindowCloseAsync("request", false);
    await showAsync();
    const dialog = DomFixture.oneOf(document, "[role=dialog]", HTMLElement);
    const title = document.getElementById(dialog.getAttribute("aria-labelledby") ?? String.empty)?.textContent?.trim();
    await vi.waitFor(() => expect(document.activeElement).toBe(DomFixture.oneOf(document, "[data-nol-close-notice=KeepOpen]", HTMLButtonElement)));
    const shown = [title, texts(".nol-close-notice-text"), texts(".nol-dialog-actions button")];
    DomFixture.oneOf(document, "[data-nol-close-notice=CloseAnyway]", HTMLButtonElement).click();

    expect(shown).toEqual(["Plan is taking a while to close",
      ["It may still be busy. If you close it anyway, its unsaved changes may be lost. Keep open stops the window from closing."], ["Keep open", "Close anyway"]]);
    expect(await canClose).toBe(true);
    await vi.waitFor(() => expect(document.querySelector("nol-close-notice-dialog")).toBeNull());
  });

  it("keeps the window open from Keep open", async () => {
    vi.useFakeTimers();
    const canClose = service.confirmWindowCloseAsync("request", false);
    await showAsync();

    DomFixture.oneOf(document, "[data-nol-close-notice=KeepOpen]", HTMLButtonElement).click();

    expect(await canClose).toBe(false);
  });

  it("counts Escape as Keep open and closes the notice", async () => {
    vi.useFakeTimers();
    const canClose = service.confirmWindowCloseAsync("request", true);
    await showAsync();
    await vi.waitFor(() => expect(document.activeElement).toBe(DomFixture.oneOf(document, "[data-nol-close-notice=KeepOpen]", HTMLButtonElement)));

    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true, cancelable: true }));

    expect(await canClose).toBe(false);
    expect(service.notice()).toBeNull();
    await vi.waitFor(() => expect(document.querySelector("nol-close-notice-dialog")).toBeNull());
  });
});
