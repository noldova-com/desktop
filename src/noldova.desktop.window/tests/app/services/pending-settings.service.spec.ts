/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { PendingSettingsService } from "../../../src/app/services/pending-settings.service";

describe("PendingSettingsService", () => {
  it("settles at once when no change is under way", async () => {
    await expect(TestBed.inject(PendingSettingsService).settledAsync()).resolves.toBeUndefined();
  });

  it("settles once every change has, one that began while it waited and one that failed included, and hands each its own outcome", async () => {
    const service = TestBed.inject(PendingSettingsService);
    const first = Promise.withResolvers<void>();
    const second = Promise.withResolvers<void>();
    const order: string[] = [];
    const failed = service.trackAsync(first.promise).catch((error: unknown) => error);

    const settled = service.settledAsync().then(() => order.push("settled"));
    const later = service.trackAsync(second.promise).then(() => order.push("later"));
    const full = new Error("The disk is full.");
    first.reject(full);
    const failure = await failed;
    order.push("first");
    second.resolve();
    await Promise.all([settled, later]);

    expect([failure, order]).toEqual([full, ["first", "later", "settled"]]);
  });
});
