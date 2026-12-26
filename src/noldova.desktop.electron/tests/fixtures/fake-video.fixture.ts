/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FakeVideoWindow } from "./fake-video-window.fixture.js";

export class FakeVideo extends FakeVideoWindow {
  public paused: boolean = false;
  public ended: boolean = false;
  public readyState: number = 4;
  public disablePictureInPicture: boolean = false;
  public webkitAudioDecodedByteCount: number = 0;
  public isConnected: boolean = true;
  public isSmall: boolean = true;
  public asked: number = 0;
  public onForbid: ((isLate: boolean) => void) | null = null;

  public requestPictureInPicture(): Promise<string> {
    this.asked += 1;
    return Promise.resolve("opened");
  }

  public matches(selector: string): boolean {
    return this.isSmall && selector === ":picture-in-picture";
  }
}
