/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewFrame, IWebViewMenuFrame } from "@noldova/desktop.electron";

export class CrashedWebViewFrame implements IWebViewFrame, IWebViewMenuFrame {
  public readonly frameTreeNodeId: number = 6;
  public readonly detached: boolean = true;

  public get origin(): string {
    return this.fail();
  }

  public get parent(): null {
    return this.fail();
  }

  public get processId(): number {
    return this.fail();
  }

  public get routingId(): number {
    return this.fail();
  }

  public isDestroyed(): boolean {
    return true;
  }

  public executeJavaScript(): Promise<unknown> {
    return Promise.reject(new Error("Render frame was disposed before WebFrameMain could be accessed"));
  }

  private fail(): never {
    throw new Error("Render frame was disposed before WebFrameMain could be accessed");
  }
}
