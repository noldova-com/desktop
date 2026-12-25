/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
export class WebViewFormDocument {
  public readonly addresses: Set<string>;
  public readonly scripts: Set<string> = new Set();
  public readonly readFrames: Set<string> = new Set();
  public readonly scriptedFrames: Set<string> = new Set();
  public readonly frames: Set<string> = new Set();
  public readonly answeredFrames: Set<string> = new Set();
  public isSecret: boolean = false;
  public isUnknown: boolean;

  public constructor(address: string, isUnknown: boolean) {
    this.addresses = new Set([address]);
    this.isUnknown = isUnknown;
  }
}
