/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FakeVideoEvent extends Event {
  private readonly video: EventTarget;

  public constructor(name: string, video: EventTarget) {
    super(name);
    this.video = video;
  }

  public override get target(): EventTarget {
    return this.video;
  }
}
