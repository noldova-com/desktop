/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class HeldFocus {
  private readonly element: HTMLElement;
  private focused: HTMLElement | null = null;

  public constructor(element: HTMLElement) {
    this.element = element;
  }

  public get isFree(): boolean {
    const { activeElement, body } = this.element.ownerDocument;
    return Object.isNull(activeElement) || activeElement === body;
  }

  public take(): void {
    const { activeElement } = this.element.ownerDocument;
    if (this.isFree || !(activeElement instanceof HTMLElement) || !this.element.contains(activeElement))
      return;
    this.focused = activeElement;
    activeElement.blur();
  }

  public giveBack(mayFocus: boolean): void {
    if (mayFocus)
      this.focused?.focus({ preventScroll: true });
    this.focused = null;
  }
}
