/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { NotificationListService } from "../../../src/app/services/notification-list.service";

describe("NotificationListService", () => {
  it("is asked for the list from the ask until it is taken", () => {
    const service = TestBed.inject(NotificationListService);
    const initial = service.isAsked();

    service.ask();
    const asked = service.isAsked();
    service.take();

    expect([initial, asked, service.isAsked()]).toEqual([false, true, false]);
  });
});
