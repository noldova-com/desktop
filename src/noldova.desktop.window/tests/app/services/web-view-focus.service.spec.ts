/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { TestBed } from "@angular/core/testing";

import { WebViewFocusService } from "../../../src/app/services/web-view-focus.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("WebViewFocusService", () => {
  let bridge: PreloadBridgeFixture;
  let view: HTMLElement;
  let ran: string[];

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    view = document.body.appendChild(document.createElement("webview"));
    view.tabIndex = 0;
    ran = [];
  });

  afterEach(() => {
    view.remove();
    PreloadBridgeFixture.remove();
  });

  it("runs at once while no web view has the focus", () => {
    TestBed.inject(WebViewFocusService).runSettled(() => ran.push("ran"));

    expect(ran).toEqual(["ran"]);
  });

  for (const isRefused of [false, true])
    it(`runs once the main process has ${isRefused ? "refused" : "answered"}, while a web view has the focus`, async () => {
      let answer: () => void = () => undefined;
      bridge.inFront = new Promise((resolve, reject) => {
        answer = isRefused ? (): void => reject(new Error("The window is gone.")) : (): void => resolve(false);
      });
      view.focus();
      TestBed.inject(WebViewFocusService).runSettled(() => ran.push("ran"));
      await Promise.resolve();
      const early = [...ran];
      answer();
      await vi.waitFor(() => expect(ran).toHaveLength(1));

      expect([early, ran, document.activeElement === view]).toEqual([[], ["ran"], true]);
    });
});
