/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class BrowserAssociations {
  public readonly http: boolean | null;
  public readonly https: boolean | null;

  public constructor(http: boolean | null, https: boolean | null) {
    this.http = http;
    this.https = https;
  }
}
