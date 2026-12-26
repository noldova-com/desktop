/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FakeVideo extends EventTarget {
  public paused: boolean = false;
  public ended: boolean = false;
  public readyState: number = 4;
  public disablePictureInPicture: boolean = false;
  public webkitAudioDecodedByteCount: number = 0;
  public asked: number = 0;

  public requestPictureInPicture(): Promise<string> {
    this.asked += 1;
    return Promise.resolve("opened");
  }
}
