/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { OtherWindow } from "../../../src/app/models/other-window";
import { OtherWindowsService } from "../../../src/app/services/other-windows.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("OtherWindowsService", () => {
  let bridge: PreloadBridgeFixture;

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
  });

  afterEach(() => PreloadBridgeFixture.remove());

  it("reads the other windows and follows each change", async () => {
    bridge.otherWindows = Promise.resolve([{ key: "w2", title: "Trip" }]);
    const service = TestBed.inject(OtherWindowsService);
    await vi.waitFor(() => expect(service.windows()).toEqual([new OtherWindow("w2", "Trip")]));
    bridge.changeOtherWindows([]);

    expect(service.windows()).toEqual([]);
  });

  it("says when the main process can't tell the other windows", async () => {
    const failure = new Error("The main process is gone.");
    const errors: unknown[] = [];
    TestBed.configureTestingModule({ providers: [{ provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } }] });
    vi.spyOn(bridge, "readOtherWindows").mockRejectedValue(failure);
    const service = TestBed.inject(OtherWindowsService);
    await vi.waitFor(() => expect(errors).toEqual([failure]));

    expect(service.windows()).toEqual([]);
  });

  it("keeps a change it was told of before the first read answers", async () => {
    let answer: (windows: unknown) => void = () => undefined;
    const first = new Promise<unknown>(resolve => answer = resolve);
    bridge.otherWindows = first;
    const service = TestBed.inject(OtherWindowsService);
    bridge.changeOtherWindows([{ key: "w3", title: "New" }]);
    answer([]);
    await first;
    await Promise.resolve();

    expect(service.windows()).toEqual([new OtherWindow("w3", "New")]);
  });
});
