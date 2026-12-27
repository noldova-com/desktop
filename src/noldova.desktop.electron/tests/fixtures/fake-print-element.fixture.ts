/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class FakePrintElement extends EventTarget {
  private readonly attributes: Map<string, string> = new Map();
  public isLeft: boolean = false;

  public override dispatchEvent(event: Event): boolean {
    return !this.isLeft && super.dispatchEvent(event);
  }

  public override addEventListener(name: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
    if (!this.isLeft)
      super.addEventListener(name, listener, options);
  }

  public getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  public setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  public removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
}
