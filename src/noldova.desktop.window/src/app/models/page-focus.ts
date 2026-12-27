/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../../resources.js";

export class PageFocus {
  public readonly page: HTMLElement;
  public readonly element: HTMLElement;

  public constructor(page: HTMLElement, element: HTMLElement) {
    this.page = page;
    this.element = element;
  }

  public restore(): boolean {
    if (!this.page.isConnected || this.page.inert || !this.page.contains(this.element) || !Object.isNull(this.element.closest(Resources.behindWebViewSelector)))
      return false;
    this.element.focus({ preventScroll: true });
    return this.page.contains(this.page.ownerDocument.activeElement);
  }
}
