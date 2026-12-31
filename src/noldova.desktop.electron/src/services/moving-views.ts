/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ICarriedPane } from "../interfaces/i-carried-pane.js";
import type { OpenWebView } from "./open-web-view.js";

export class MovingViews {
  private readonly panes: readonly ICarriedPane[];
  private readonly find: () => readonly OpenWebView[];
  private readonly views: readonly OpenWebView[];

  public constructor(panes: readonly ICarriedPane[], find: () => readonly OpenWebView[]) {
    this.panes = panes;
    this.find = find;
    this.views = find();
  }

  public get isUnchanged(): boolean {
    const open = this.find();
    return open.length === this.views.length && this.views.every(t => open.includes(t) && t.isAsSavedForMove);
  }

  public get filesWithPage(): readonly string[] {
    return this.views.map(t => t.fileWithPage).filter(t => !Object.isNull(t));
  }

  public async saveAsync(): Promise<boolean> {
    const saved = await Promise.all(this.views.map(t => t.saveForMoveAsync(new Set(this.panes.filter(({ pane }) => t.info.pane.equals(pane)).flatMap(({ accepted }) => [...accepted])))));
    return !saved.includes(false);
  }

  public release(): void {
    const open = this.find();
    for (const view of this.views.filter(t => open.includes(t)))
      view.dropSession();
  }
}
