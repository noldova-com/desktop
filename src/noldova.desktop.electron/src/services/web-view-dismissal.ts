/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewInput } from "../interfaces/i-web-view-input.js";
import { Resources } from "../resources.js";

export class WebViewDismissal {
  private readonly tell: (watch: number, reason: string) => void;
  private watch: number | null = null;
  private isEscapeTaken: boolean = false;

  public constructor(tell: (watch: number, reason: string) => void) {
    this.tell = tell;
  }

  public follow(watch: number | null): void {
    this.watch = watch;
  }

  public takesDown(input: IWebViewInput): boolean {
    if (input.key !== Resources.escapeKey)
      return false;
    if (input.isAutoRepeat)
      return this.isEscapeTaken;
    this.isEscapeTaken = !Object.isNull(this.watch) && !input.control && !input.alt && !input.shift && !input.meta;
    if (this.isEscapeTaken)
      this.end(Resources.escapeDismissal);
    return this.isEscapeTaken;
  }

  public takesUp(input: IWebViewInput): boolean {
    if (input.key !== Resources.escapeKey || !this.isEscapeTaken)
      return false;
    this.isEscapeTaken = false;
    return true;
  }

  public releaseKey(): void {
    this.isEscapeTaken = false;
  }

  public notePress(): void {
    this.end(Resources.clickDismissal);
  }

  public noteNavigation(): void {
    this.end(Resources.navigationDismissal);
  }

  private end(reason: string): void {
    const watch = this.watch;
    this.watch = null;
    if (!Object.isNull(watch))
      this.tell(watch, reason);
  }
}
