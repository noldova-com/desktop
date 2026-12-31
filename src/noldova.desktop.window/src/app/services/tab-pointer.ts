/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class TabPointer {
  private readonly element: HTMLElement;
  private readonly pointerId: number;
  private isStarted: boolean = false;
  private readonly listening: AbortController = new AbortController();

  public constructor(element: HTMLElement, press: PointerEvent, move: (event: PointerEvent) => void, end: () => void, cancel: () => void) {
    this.element = element;
    this.pointerId = press.pointerId;
    const document = element.ownerDocument;
    const { signal } = this.listening;
    const own = (act: (event: PointerEvent) => void) => (event: PointerEvent): void => {
      if (event.pointerId === this.pointerId)
        act(event);
    };
    document.addEventListener("pointermove", own(event => {
      if ((event.buttons & 1) === 0)
        cancel();
      else
        move(event);
    }), { signal });
    document.addEventListener("pointerup", own(() => end()), { signal });
    document.addEventListener("pointercancel", own(() => cancel()), { signal });
    element.addEventListener("lostpointercapture", own(() => cancel()), { signal });
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !this.isStarted)
        return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }, { capture: true, signal });
    window.addEventListener("blur", () => cancel(), { signal });
  }

  public start(): void {
    this.isStarted = true;
    this.element.setPointerCapture(this.pointerId);
  }

  public stop(): void {
    this.listening.abort();
    if (this.element.hasPointerCapture(this.pointerId))
      this.element.releasePointerCapture(this.pointerId);
  }
}
