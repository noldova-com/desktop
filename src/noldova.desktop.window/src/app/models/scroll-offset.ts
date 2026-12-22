/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ScrollOffset {
  public readonly element: Element;
  public readonly top: number;
  public readonly left: number;

  public constructor(element: Element, top: number, left: number) {
    this.element = element;
    this.top = top;
    this.left = left;
  }

  public static of(element: Element): ScrollOffset {
    return new ScrollOffset(element, element.scrollTop, element.scrollLeft);
  }

  public get isLost(): boolean {
    return (this.top !== 0 || this.left !== 0) && this.element.scrollTop === 0 && this.element.scrollLeft === 0;
  }

  public get isReached(): boolean {
    return Math.abs(this.element.scrollTop - this.top) < 1 && Math.abs(this.element.scrollLeft - this.left) < 1;
  }

  public restore(): void {
    this.element.scrollTop = this.top;
    this.element.scrollLeft = this.left;
  }
}
