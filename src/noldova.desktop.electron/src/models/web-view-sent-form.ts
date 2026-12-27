/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewSentForm {
  public readonly address: string;
  public readonly contentType: string;
  public readonly body: readonly Uint8Array[];

  public constructor(address: string, contentType: string, body: readonly Uint8Array[]) {
    this.address = address;
    this.contentType = contentType;
    this.body = [...body];
  }
}
