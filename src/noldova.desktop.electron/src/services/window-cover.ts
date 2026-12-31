/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { ICoverView } from "../interfaces/i-cover-view.js";
import type { IWindowCover } from "../interfaces/i-window-cover.js";

export class WindowCover implements IWindowCover {
  private readonly open: (lost: () => void) => ICoverView | null;
  private view: ICoverView | null = null;
  private isReady: boolean = false;
  private showing: PromiseWithResolvers<boolean> | null = null;

  public constructor(open: (lost: () => void) => ICoverView | null) {
    this.open = open;
  }

  public prepare(): void {
    if (!Object.isNull(this.view))
      return;
    const view: ICoverView | null = this.open(() => this.forget(view));
    this.view = view;
    void view?.loadAsync().then(() => this.noteLoaded(view), () => this.forget(view));
  }

  public async showAsync(): Promise<boolean> {
    this.prepare();
    const view = this.view;
    if (!this.isReady || Object.isNull(view))
      return false;
    view.show();
    return await (this.showing ?? this.paint(view)).promise;
  }

  public hide(): void {
    if (Object.isNull(this.showing))
      return;
    this.answerNo();
    this.view?.hide();
  }

  private paint(view: ICoverView): PromiseWithResolvers<boolean> {
    const showing = Promise.withResolvers<boolean>();
    this.showing = showing;
    void view.paintAsync().then(() => showing.resolve(true), () => this.hideUnpainted(showing));
    return showing;
  }

  private hideUnpainted(showing: PromiseWithResolvers<boolean>): void {
    if (this.showing === showing)
      this.hide();
  }

  private answerNo(): void {
    this.showing?.resolve(false);
    this.showing = null;
  }

  private noteLoaded(view: ICoverView | null): void {
    if (view === this.view)
      this.isReady = true;
  }

  private forget(view: ICoverView | null): void {
    if (Object.isNull(view) || view !== this.view)
      return;
    this.view = null;
    this.isReady = false;
    this.answerNo();
    view.close();
  }
}
