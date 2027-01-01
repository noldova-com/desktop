/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { IKeyStroke } from "@noldova/desktop.protocol";

import type { IWebViewInput } from "../interfaces/i-web-view-input.js";
import { Resources } from "../resources.js";

export class WebViewShortcutWait {
  private readonly cancelInWindow: () => void;
  private readonly show: (hint?: string) => void;
  private readonly swallowed: Set<string> = new Set();
  private first: IWebViewInput | null = null;
  private label: string | undefined;

  public constructor(cancelInWindow: () => void, show: (hint?: string) => void = () => undefined) {
    this.cancelInWindow = cancelInWindow;
    this.show = show;
  }

  public get hint(): string | undefined {
    return this.label;
  }

  public get isPending(): boolean {
    return !Object.isNull(this.first);
  }

  public start(input: IWebViewInput): void {
    this.first = input;
  }

  public awaits(input: IWebViewInput): boolean {
    return this.first === input;
  }

  public answer(input: IWebViewInput, hint?: string): void {
    if (this.first !== input)
      return;
    this.first = null;
    if (!Object.isUndefined(hint)) {
      this.swallowed.add(input.code);
      this.label = hint;
      this.show(hint);
    }
  }

  public cancel(): void {
    if (this.isPending || !Object.isUndefined(this.label)) {
      this.cancelInWindow();
      this.first = null;
      this.clear();
    }
  }

  public takes(input: IWebViewInput, press: (stroke: IKeyStroke) => void): boolean {
    if (input.type === Resources.keyUpType)
      return this.swallowed.delete(input.code);
    if (!Resources.keyDownInputs.includes(input.type))
      return false;
    if (input.isAutoRepeat)
      return this.swallowed.has(input.code) || !Object.isUndefined(this.label);
    this.swallowed.delete(input.code);
    if (Object.isUndefined(this.label))
      return false;
    this.swallowed.add(input.code);
    if (Resources.nonActivatingKeys.includes(input.key) && input.key !== Resources.escapeKey)
      return true;
    this.clear();
    const key = input.isComposing === true ? Resources.composedKey : input.key;
    press({ key, code: input.code, ctrlKey: input.control, altKey: input.alt, shiftKey: input.shift, metaKey: input.meta });
    return true;
  }

  private clear(): void {
    this.label = undefined;
    this.show();
  }
}
