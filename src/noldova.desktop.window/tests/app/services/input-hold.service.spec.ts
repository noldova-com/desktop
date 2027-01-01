/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { InputHoldService } from "../../../src/app/services/input-hold.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("InputHoldService", () => {
  let bridge: PreloadBridgeFixture;
  let service: InputHoldService;
  let stop: () => void;
  let field: HTMLTextAreaElement;
  let keys: string[];
  const note = (event: KeyboardEvent): number => keys.push(event.key);
  const press = (key: string): boolean => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    service = TestBed.inject(InputHoldService);
    stop = service.listen();
    field = document.createElement("textarea");
    document.body.append(field);
    field.focus();
    keys = [];
    document.addEventListener("keydown", note);
  });

  afterEach(() => {
    stop();
    document.removeEventListener("keydown", note);
    field.remove();
    PreloadBridgeFixture.remove();
  });

  it("takes the focus and every key from the page while its input is held, and gives both back", () => {
    press("a");
    bridge.holdInput(true);
    bridge.holdInput(true);
    const isTaken = press("b");
    field.focus();
    const held = [document.body.inert, document.activeElement === field, isTaken];
    bridge.holdInput(false);
    press("c");

    expect(held).toEqual([true, false, false]);
    expect([document.body.inert, document.activeElement === field, keys]).toEqual([false, true, ["a", "c"]]);
  });

  it("lets the page's question be answered meanwhile, and gives the focus back to where it was before", () => {
    bridge.holdInput(true);
    service.setAsking(true);
    const asked = [document.body.inert, document.activeElement === field];
    service.setAsking(false);
    const heldAgain = document.body.inert;
    bridge.holdInput(false);

    expect([asked, heldAgain]).toEqual([[false, false], true]);
    expect(document.activeElement).toBe(field);
  });

  it("holds nothing for a question alone, and lets go once it stops listening", () => {
    service.setAsking(true);
    service.setAsking(false);
    const alone = [document.body.inert, document.activeElement === field];
    bridge.holdInput(true);
    stop();
    const stopped = document.body.inert;
    bridge.holdInput(true);

    expect([alone, stopped, document.body.inert]).toEqual([[false, true], false, false]);
  });
});
