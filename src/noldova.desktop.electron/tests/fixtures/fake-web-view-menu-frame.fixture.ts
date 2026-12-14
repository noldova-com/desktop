/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewMenuFrame } from "@noldova/desktop.electron";

export class FakeWebViewMenuFrame implements IWebViewMenuFrame {
  private process: number;
  private routing: number;
  private readonly around: IWebViewMenuFrame | null;
  public detached: boolean = false;
  public destroyed: boolean = false;

  public constructor(processId: number = 1, routingId: number = 1, parent: IWebViewMenuFrame | null = null) {
    this.process = processId;
    this.routing = routingId;
    this.around = parent;
  }

  public get processId(): number {
    return this.read(this.process);
  }

  public get routingId(): number {
    return this.read(this.routing);
  }

  public get parent(): IWebViewMenuFrame | null {
    return this.read(this.around);
  }

  public isDestroyed(): boolean {
    return this.destroyed;
  }

  public moveTo(processId: number, routingId: number): void {
    this.process = processId;
    this.routing = routingId;
  }

  private read<T>(value: T): T {
    if (this.destroyed)
      throw new Error("Render frame was disposed before WebFrameMain could be accessed");
    return value;
  }
}
