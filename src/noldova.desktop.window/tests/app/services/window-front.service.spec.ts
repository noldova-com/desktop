/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { describe, expect, it } from "vitest";

import { WindowPartTokens } from "../../../src/app/models/window-part-tokens.js";
import { WindowFrontService } from "../../../src/app/services/window-front.service.js";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture.js";

describe("WindowFrontService", () => {
  it("reads whether the window is in front, follows each change, and gives window parts the same signal", async () => {
    const bridge = PreloadBridgeFixture.install();
    const isInFront = TestBed.inject(WindowPartTokens.windowInFront);
    const states = [isInFront()];

    await expect.poll(() => isInFront()).toBe(true);
    for (const state of [false, true]) {
      bridge.changeInFront(state);
      states.push(isInFront());
    }

    expect(isInFront).toBe(TestBed.inject(WindowFrontService).isInFront);
    expect(states).toEqual([false, false, true]);
  });

  it("keeps what an event said when the first answer comes after it", async () => {
    const bridge = PreloadBridgeFixture.install();
    const service = TestBed.inject(WindowFrontService);

    bridge.changeInFront(false);
    await bridge.inFront;
    await new Promise(t => { setTimeout(t); });

    expect(service.isInFront()).toBe(false);
  });

  it("hands on a read that fails, and stops listening with the window", async () => {
    const errors: unknown[] = [];
    const bridge = PreloadBridgeFixture.install();
    bridge.inFront = Promise.reject(new Error("The window closed."));
    TestBed.configureTestingModule({ providers: [{ provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } }] });
    const service = TestBed.inject(WindowFrontService);

    await expect.poll(() => errors.map(String)).toEqual(["Error: The window closed."]);
    const listening = bridge.inFrontListenerCount;
    TestBed.resetTestingModule();

    expect([service.isInFront(), listening, bridge.inFrontListenerCount]).toEqual([false, 1, 0]);
  });
});
