/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { InteractivityChecker } from "@angular/cdk/a11y";
import { DOCUMENT } from "@angular/common";
import { DestroyRef, Injectable, inject } from "@angular/core";

import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class FullScreenFocusService {
  private readonly document: Document = inject(DOCUMENT);
  private readonly checker: InteractivityChecker = inject(InteractivityChecker);
  private exit: AbortController | null = null;
  private giveFocus: (() => void) | null = null;

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.exit?.abort());
  }

  public keepUntilExit(): void {
    if (!Object.isNull(this.exit))
      return;
    const exit = new AbortController();
    this.exit = exit;
    this.followRequests(exit.signal);
    exit.signal.addEventListener(Resources.abortEvent, () => {
      this.exit = null;
      this.forget();
    });
    this.document.addEventListener(Resources.focusInEvent, () => this.forget(), { capture: true, signal: exit.signal });
    this.document.addEventListener(Resources.fullScreenChangeEvent, () => {
      if (!Object.isNull(this.document.fullscreenElement))
        return;
      const giveFocus = this.giveFocus;
      exit.abort();
      giveFocus?.();
    }, { signal: exit.signal });
  }

  private followRequests(signal: AbortSignal): void {
    const focus = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = new Proxy(focus, {
      apply: (_, element: HTMLElement, options: [FocusOptions?]) => {
        focus.apply(element, options);
        this.note(element, () => focus.apply(element, options));
      }
    });
    signal.addEventListener(Resources.abortEvent, () => {
      HTMLElement.prototype.focus = focus;
    });
  }

  private note(element: HTMLElement, giveFocus: () => void): void {
    if (this.document.activeElement === element || !this.checker.isFocusable(element))
      return;
    this.giveFocus = giveFocus;
    Object.defineProperty(this.document, Resources.activeElementProperty, { configurable: true, get: () => this.readActive(element) });
  }

  private readActive(element: HTMLElement): Element | null {
    if (element.isConnected)
      return element;
    this.forget();
    return this.document.activeElement;
  }

  private forget(): void {
    this.giveFocus = null;
    Reflect.deleteProperty(this.document, Resources.activeElementProperty);
  }
}
