/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewSessionFile {
  public readonly path: string;
  public readonly time: number;

  public constructor(path: string, time: number) {
    this.path = path;
    this.time = time;
  }
}
