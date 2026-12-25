/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, type Signal, type WritableSignal, signal } from "@angular/core";

@Injectable({ providedIn: "root" })
export class NotificationListService {
  private readonly askedValue: WritableSignal<boolean> = signal(false);

  public readonly isAsked: Signal<boolean> = this.askedValue.asReadonly();

  public ask(): void {
    this.askedValue.set(true);
  }

  public take(): void {
    this.askedValue.set(false);
  }
}
