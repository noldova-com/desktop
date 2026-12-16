/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FakePrintPress extends Event {
  public readonly relatedTarget: EventTarget | null;

  public constructor(name: string, options: { readonly relatedTarget?: EventTarget; readonly cancelable?: boolean } = {}) {
    super(name, options);
    this.relatedTarget = options.relatedTarget ?? null;
  }
}
