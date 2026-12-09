/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IPreventableEvent } from "../interfaces/i-preventable-event.js";

export class ObservedPreventableEvent implements IPreventableEvent {
  private readonly event: IPreventableEvent;
  private prevented: boolean = false;

  public constructor(event: IPreventableEvent) {
    this.event = event;
  }

  public get isPrevented(): boolean {
    return this.prevented;
  }

  public preventDefault(): void {
    this.prevented = true;
    this.event.preventDefault();
  }
}
