/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FakeSubmitEvent extends Event {
  public readonly submitter: EventTarget;

  public constructor(name: string, options: { readonly submitter: EventTarget; readonly cancelable: boolean }) {
    super(name, options);
    if (!(options.submitter instanceof EventTarget))
      throw new TypeError("not an element");
    this.submitter = options.submitter;
  }
}
