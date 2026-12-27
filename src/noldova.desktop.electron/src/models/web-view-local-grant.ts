/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class WebViewLocalGrant {
  public readonly origin: string;
  public readonly addresses: ReadonlySet<string> | null;

  public constructor(origin: string, addresses: ReadonlySet<string> | null) {
    this.origin = origin;
    this.addresses = addresses;
  }

  public get isNamed(): boolean {
    return !Object.isNull(this.addresses);
  }

  public at(origin: string): WebViewLocalGrant {
    return new WebViewLocalGrant(origin, this.addresses);
  }
}
