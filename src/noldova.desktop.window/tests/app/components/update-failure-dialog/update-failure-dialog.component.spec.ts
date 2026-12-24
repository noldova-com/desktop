/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import "@noldova/context.core";
import { userEvent } from "vitest/browser";

import { ProductName } from "../../../../src/app/models/product-name";
import { UpdateFailureService } from "../../../../src/app/services/update-failure.service";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";

describe("UpdateFailureDialogComponent", () => {
  const REASON = "Another update of Noldova Desktop Sample is under way.";
  let bridge: PreloadBridgeFixture;
  let stopListening: () => void;

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    stopListening = TestBed.inject(UpdateFailureService).listen();
  });

  afterEach(async () => {
    stopListening();
    TestBed.inject(UpdateFailureService).close();
    await vi.waitFor(() => expect(findDialog()).toBeNull());
    PreloadBridgeFixture.remove();
  });

  function findDialog(): HTMLElement | null {
    return document.querySelector("[role=dialog]");
  }

  function button(choice: string): HTMLButtonElement {
    return DomFixture.oneOf(document, `[data-nol-update-failure=${choice}]`, HTMLButtonElement);
  }

  async function failAsync(reason: string): Promise<void> {
    bridge.tellUpdateFailure(reason);
    await vi.waitFor(() => expect(document.activeElement).toBe(button("Retry")));
  }

  it("says why the update failed and what to do, with trying again as the focused choice, which restarts to the ready update", async () => {
    bridge.publishUpdate({ kind: "Ready", version: "1.3.0", progress: null, checkedAt: null, reason: REASON, mustMove: false });

    await failAsync(REASON);
    const title = document.getElementById(findDialog()?.getAttribute("aria-labelledby") ?? String.empty)?.textContent;
    const texts = [...document.querySelectorAll(".nol-update-failure-text")].map(t => t.textContent);
    const buttons = [...document.querySelectorAll(".nol-dialog-actions button")].map(t => t.textContent?.trim());
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(findDialog()).toBeNull());

    expect(title).toBe("The update failed");
    expect(texts).toEqual([REASON, `Nothing was installed. If it fails again, quit ${ProductName.current}, open it and update from there.`]);
    expect(buttons).toEqual(["Close", "Try again"]);
    expect(bridge.updateActions).toEqual(["Restart"]);
  });

  it("checks for updates again when the downloaded update is no longer usable", async () => {
    bridge.publishUpdate({ kind: "Failed", version: null, progress: null, checkedAt: null, reason: REASON, mustMove: false });

    await failAsync(REASON);
    button("Retry").click();
    await vi.waitFor(() => expect(findDialog()).toBeNull());

    expect(bridge.updateActions).toEqual(["Check"]);
  });

  it("closes from its button, from Close at the top right and with Escape, and changes nothing", async () => {
    const closings: (() => Promise<void> | void)[] = [
      () => button("Close").click(), () => document.querySelector<HTMLButtonElement>(".nol-dialog-header .nol-dialog-close")?.click(), () => userEvent.keyboard("{Escape}")
    ];

    for (const close of closings) {
      await failAsync(REASON);
      await close();
      await vi.waitFor(() => expect(findDialog()).toBeNull());
    }

    expect(bridge.updateActions).toEqual([]);
  });

  it("shows the reason of the last failure in the one dialog", async () => {
    await failAsync(REASON);

    bridge.tellUpdateFailure("The update stopped on an unexpected error.");
    await vi.waitFor(() => expect(document.querySelector(".nol-update-failure-reason")?.textContent).toBe("The update stopped on an unexpected error."));

    expect(document.querySelectorAll("[role=dialog]").length).toBe(1);
  });
});
