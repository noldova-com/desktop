/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type Provider, type WritableSignal, signal } from "@angular/core";

import { TimeFormatsService } from "../../src/app/services/time-formats.service";

export class TimeFormatsFixture {
  public readonly time: WritableSignal<string> = signal("h:mm a");
  public readonly dateTime: WritableSignal<string> = signal("MMM d, yyyy, h:mm a");

  public get provider(): Provider {
    return { provide: TimeFormatsService, useValue: this };
  }

  public use(time: string, dateTime: string): void {
    this.time.set(time);
    this.dateTime.set(dateTime);
  }
}
