/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FakeVideoWindow extends EventTarget {
  private readonly heard: (readonly [string, EventListenerOrEventListenerObject | null, boolean | AddEventListenerOptions | undefined])[] = [];

  public override addEventListener(name: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
    this.heard.push([name, listener, options]);
    super.addEventListener(name, listener, options);
  }

  public forget(): void {
    for (const [name, listener, options] of this.heard.splice(0))
      super.removeEventListener(name, listener, options);
  }
}
