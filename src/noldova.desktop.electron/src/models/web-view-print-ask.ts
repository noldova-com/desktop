/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewPrintAsk {
  public readonly name: string;
  public readonly session: string | null;
  public readonly askedAt: number;
  public isLate: boolean = false;

  public constructor(name: string, session: string | null, askedAt: number) {
    this.name = name;
    this.session = session;
    this.askedAt = askedAt;
  }
}
