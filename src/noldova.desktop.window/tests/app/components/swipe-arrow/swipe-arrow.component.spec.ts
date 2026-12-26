/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { WebViewAction } from "@noldova/desktop.protocol";

import { SwipeArrowComponent } from "../../../../src/app/components/swipe-arrow/swipe-arrow.component";
import { DomFixture } from "../../../fixtures/dom.fixture";

describe("SwipeArrowComponent", () => {
  async function renderAsync(action: WebViewAction): Promise<ComponentFixture<SwipeArrowComponent>> {
    const fixture = TestBed.createComponent(SwipeArrowComponent);
    fixture.componentRef.setInput("action", action);
    Object.assign(DomFixture.host(fixture).style, { position: "absolute", width: "400px", height: "200px" });
    await fixture.whenStable();
    return fixture;
  }

  it.each([
    [WebViewAction.Back, "arrow_back", true],
    [WebViewAction.Forward, "arrow_forward", false]
  ])("points %s from the side the page comes from, halfway down, and leaves the readers of the page alone", async (action, glyph, isLeft) => {
    const fixture = await renderAsync(action);
    const host = DomFixture.host(fixture);
    const frame = host.getBoundingClientRect();
    const box = host.querySelector(".nol-swipe-arrow")?.getBoundingClientRect() ?? new DOMRect();

    expect([host.getAttribute("aria-hidden"), host.textContent.trim()]).toEqual(["true", glyph]);
    expect(box.left - frame.left < frame.right - box.right).toBe(isLeft);
    expect(Math.abs((box.top + box.bottom - frame.top - frame.bottom) / 2)).toBeLessThan(1);
    expect(box.width).toBe(box.height);
  });
});
