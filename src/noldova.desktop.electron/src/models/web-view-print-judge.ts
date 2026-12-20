/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewPrintJudge {
  public readonly host: string | null;
  public readonly suffix: string | null;
  public script: Promise<string | null> = Promise.resolve(null);
  public wrapper: Promise<string | null | undefined> = Promise.resolve(undefined);
  public added: Promise<string | null | undefined> | null = null;
  public isInPlace: boolean = false;
  public isLate: boolean = false;
  public isHeldBack: boolean = false;
  public isOwed: boolean = false;
  public hasEarlier: boolean = false;
  public hasRunUnconfirmed: boolean = false;

  public constructor(host: string | null = null, suffix: string | null = null) {
    this.host = host;
    this.suffix = suffix;
  }
}
