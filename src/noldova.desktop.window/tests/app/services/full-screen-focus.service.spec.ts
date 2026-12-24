/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { FullScreenFocusService } from "../../../src/app/services/full-screen-focus.service";
import { FullScreenFixture } from "../../fixtures/full-screen.fixture";

describe("FullScreenFocusService", () => {
  const focus = HTMLElement.prototype.focus;
  let content: HTMLElement;
  let first: HTMLElement;
  let second: HTMLElement;
  let fullScreen: FullScreenFixture;

  beforeEach(() => {
    content = document.body.appendChild(document.createElement("div"));
    first = content.appendChild(document.createElement("button"));
    second = content.appendChild(document.createElement("input"));
    fullScreen = new FullScreenFixture();
  });

  afterEach(() => {
    fullScreen.end();
    content.remove();
    vi.restoreAllMocks();
  });

  it("gives the last focus the engine ignored once the document has left full screen, and reads as the document's focus until then", () => {
    TestBed.inject(FullScreenFocusService).keepUntilExit();

    first.focus();
    const afterFirst = document.activeElement;
    second.focus();
    second.focus();
    const during = [document.activeElement, content.contains(FullScreenFixture.focused)];
    FullScreenFixture.report();
    const stillFull = FullScreenFixture.focused;
    fullScreen.end();
    FullScreenFixture.report();

    expect([afterFirst, ...during]).toEqual([first, second, false]);
    expect(stillFull).not.toBe(second);
    expect([FullScreenFixture.focused, document.activeElement]).toEqual([second, second]);
  });

  it("keeps the caller's choice not to scroll", () => {
    content.style.cssText = "height: 50px; overflow: auto";
    second.style.cssText = "display: block; margin-top: 500px";
    TestBed.inject(FullScreenFocusService).keepUntilExit();

    second.focus({ preventScroll: true });
    fullScreen.end();
    FullScreenFixture.report();

    expect([FullScreenFixture.focused, content.scrollTop]).toEqual([second, 0]);
  });

  it.each([
    { by: "a call", move: () => second.focus() },
    { by: "the engine itself, as a click does", move: () => focus.call(second) }
  ])("leaves a focus moved meanwhile by $by where it is", ({ move }) => {
    TestBed.inject(FullScreenFocusService).keepUntilExit();

    first.focus();
    fullScreen.end();
    move();
    FullScreenFixture.report();

    expect([FullScreenFixture.focused, document.activeElement]).toEqual([second, second]);
  });

  it("gives nothing when no focus was asked for, and forgets an element that has gone", () => {
    const service = TestBed.inject(FullScreenFocusService);
    service.keepUntilExit();
    const before = document.activeElement;

    first.focus();
    first.remove();
    const during = document.activeElement;
    fullScreen.end();
    FullScreenFixture.report();
    const afterGone = FullScreenFixture.focused;
    service.keepUntilExit();
    FullScreenFixture.report();

    expect([during, afterGone, FullScreenFixture.focused]).toEqual([before, null, null]);
  });

  it.each(["disabled", "hidden", "inert"])("passes over a control that is %s, as the engine does", attribute => {
    TestBed.inject(FullScreenFocusService).keepUntilExit();
    second.setAttribute(attribute, "");

    first.focus();
    second.focus();
    const during = document.activeElement;
    fullScreen.end();
    FullScreenFixture.report();

    expect([during, FullScreenFixture.focused]).toEqual([first, first]);
  });

  it("puts the engine's own focus back once full screen has ended, and when the app goes meanwhile", () => {
    const service = TestBed.inject(FullScreenFocusService);

    service.keepUntilExit();
    service.keepUntilExit();
    first.focus();
    const during = [HTMLElement.prototype.focus === focus, Object.hasOwn(document, "activeElement")];
    fullScreen.end();
    FullScreenFixture.report();
    const after = [HTMLElement.prototype.focus === focus, Object.hasOwn(document, "activeElement")];
    service.keepUntilExit();
    const again = HTMLElement.prototype.focus === focus;
    TestBed.resetTestingModule();

    expect([during, after, again, HTMLElement.prototype.focus === focus]).toEqual([[false, true], [true, false], false, true]);
  });
});
