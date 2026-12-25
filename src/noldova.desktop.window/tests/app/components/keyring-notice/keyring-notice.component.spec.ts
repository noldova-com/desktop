/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ComponentFixture, TestBed } from "@angular/core/testing";

import { KeyringNoticeComponent } from "../../../../src/app/components/keyring-notice/keyring-notice.component";
import { DomFixture } from "../../../fixtures/dom.fixture";

describe("KeyringNoticeComponent", () => {
  async function renderAsync(isLocked: boolean): Promise<ComponentFixture<KeyringNoticeComponent>> {
    const fixture = TestBed.createComponent(KeyringNoticeComponent);
    fixture.componentRef.setInput("isLocked", isLocked);
    await fixture.whenStable();
    return fixture;
  }

  it.each([
    [true, "Your system's keyring is locked. Your saved sign-ins are safe, but you can't use them now, and new ones won't be kept. Unlock the keyring and start Noldova Desktop Sample again."],
    [false, "Noldova Desktop Sample found no keyring on this computer, so other programs could read the sign-ins saved here."]
  ])("says what the keyring lacks, as a status, when it is locked: %s", async (isLocked, text) => {
    const fixture = await renderAsync(isLocked);

    expect(DomFixture.host(fixture).getAttribute("role")).toBe("status");
    expect(DomFixture.host(fixture).querySelector("p")?.textContent.trim()).toBe(text);
  });

  it("asks to be closed with its button, which has a name", async () => {
    const fixture = await renderAsync(true);
    let closes = 0;
    fixture.componentInstance.closed.subscribe(() => closes += 1);
    const button = DomFixture.host(fixture).querySelector("button");
    button?.click();

    expect([button?.getAttribute("aria-label"), closes]).toEqual(["Dismiss", 1]);
  });
});
