/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FakeEventMethods {
  public addEventListener(this: EventTarget, name: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
    this.addEventListener(name, listener, options);
  }

  public removeEventListener(this: EventTarget, name: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void {
    this.removeEventListener(name, listener, options);
  }

  public dispatchEvent(this: EventTarget, event: Event): boolean {
    return this.dispatchEvent(event);
  }
}
