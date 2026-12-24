/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT } from "@angular/common";
import { DestroyRef, Injectable, inject } from "@angular/core";

import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class FullScreenExitService {
  private readonly document: Document = inject(DOCUMENT);
  private readonly waiting: (() => void)[] = [];
  private exit: AbortController | null = null;

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.exit?.abort());
  }

  public runOutside(run: () => void): void {
    this.leave();
    if (Object.isNull(this.exit))
      run();
    else
      this.waiting.push(run);
  }

  public leave(): void {
    if (!Object.isNull(this.exit) || !this.isInFullScreen())
      return;
    const exit = new AbortController();
    this.exit = exit;
    const look = (): void => {
      if (this.isInFullScreen())
        this.request(exit);
      else
        this.finish(exit);
    };
    this.document.addEventListener(Resources.fullScreenChangeEvent, look, { signal: exit.signal });
    this.document.addEventListener(Resources.visibilityChangeEvent, look, { signal: exit.signal });
    this.request(exit);
  }

  private isInFullScreen(): boolean {
    return !Object.isNull(this.document.fullscreenElement) && !this.document.hidden;
  }

  private request(exit: AbortController): void {
    void this.document.exitFullscreen().catch(() => this.finish(exit));
  }

  private finish(exit: AbortController): void {
    if (exit.signal.aborted)
      return;
    exit.abort();
    this.exit = null;
    this.waiting.splice(0).forEach(t => queueMicrotask(t));
  }
}
