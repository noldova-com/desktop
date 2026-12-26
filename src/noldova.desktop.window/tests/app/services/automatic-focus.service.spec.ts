/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { AutomaticFocusService } from "../../../src/app/services/automatic-focus.service";

describe("AutomaticFocusService", () => {
  it("runs a move as an automatic one and answers with what the move does, and no longer once it ended", () => {
    const service = TestBed.inject(AutomaticFocusService);
    const before = service.isRunning;

    const during = service.run(() => service.isRunning);

    expect([before, during, service.isRunning]).toEqual([false, true, false]);
  });

  it("no longer runs an automatic move once the move failed", () => {
    const service = TestBed.inject(AutomaticFocusService);
    const failure = new Error("The place is gone.");

    expect(() => service.run(() => {
      throw failure;
    })).toThrow(failure);

    expect(service.isRunning).toBe(false);
  });
});
