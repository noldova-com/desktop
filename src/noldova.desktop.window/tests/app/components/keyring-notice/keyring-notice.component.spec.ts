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
  async function renderAsync(): Promise<ComponentFixture<KeyringNoticeComponent>> {
    const fixture = TestBed.createComponent(KeyringNoticeComponent);
    fixture.componentRef.setInput("text", "Your system's keyring can't be opened.");
    await fixture.whenStable();
    return fixture;
  }

  it("says its text as a status", async () => {
    const fixture = await renderAsync();

    expect(DomFixture.host(fixture).getAttribute("role")).toBe("status");
    expect(DomFixture.host(fixture).querySelector("p")?.textContent.trim()).toBe("Your system's keyring can't be opened.");
  });

  it("asks to be closed with its button, which has a name", async () => {
    const fixture = await renderAsync();
    let closes = 0;
    fixture.componentInstance.closed.subscribe(() => closes += 1);
    const button = DomFixture.host(fixture).querySelector("button");
    button?.click();

    expect([button?.getAttribute("aria-label"), closes]).toEqual(["Dismiss", 1]);
  });
});
