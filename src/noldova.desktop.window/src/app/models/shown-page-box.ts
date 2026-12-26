/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { PageBoxComponent } from "../components/page-box/page-box.component.js";
import type { IWebViewLayer } from "../interfaces/i-web-view-layer.js";

export class ShownPageBox {
  public readonly id: number;
  public readonly layer: IWebViewLayer<PageBoxComponent>;

  public constructor(id: number, layer: IWebViewLayer<PageBoxComponent>) {
    this.id = id;
    this.layer = layer;
  }

  public get hasFocus(): boolean {
    return this.holds(this.element.ownerDocument.activeElement);
  }

  public holds(element: Element | null): boolean {
    return this.element.contains(element);
  }

  private get element(): HTMLElement {
    return this.layer.componentRef.location.nativeElement;
  }
}
