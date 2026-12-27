/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FakeVideoRoot {
  public pictureInPictureElement: object | null;

  public constructor(inside: object | null) {
    this.pictureInPictureElement = inside;
  }
}
