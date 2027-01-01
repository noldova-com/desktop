/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as waitForTurn } from "node:timers/promises";

import type { Debugger } from "electron";

import type { IWebViewDebugger } from "../interfaces/i-web-view-debugger.js";

export class ElectronWebViewDebugger implements IWebViewDebugger {
  private readonly source: IWebViewDebugger;
  private readonly isPopUp: boolean;
  private isDetaching: boolean = false;

  public constructor(source: IWebViewDebugger, isPopUp: boolean) {
    this.source = source;
    this.isPopUp = isPopUp;
  }

  public attach(protocolVersion: string): void {
    this.source.attach(protocolVersion);
  }

  public isAttached(): boolean {
    return this.source.isAttached();
  }

  public detach(): void {
    this.isDetaching = true;
    try {
      this.source.detach();
    }
    finally {
      this.isDetaching = false;
    }
  }

  public async sendCommand(method: string, params: object, sessionId?: string): ReturnType<Debugger["sendCommand"]> {
    try {
      return await this.source.sendCommand(method, params, sessionId);
    }
    catch (error) {
      if (!this.source.isAttached())
        await waitForTurn();
      throw error;
    }
  }

  public on(event: "message", listener: (event: unknown, method: string, params: unknown, sessionId: string) => void): unknown;
  public on(event: "detach", listener: (event: unknown, reason: string) => void): unknown;
  public on(event: "message" | "detach", listener: (event: unknown, first: string, params: unknown, sessionId: string) => void): unknown {
    if (event === "message")
      return this.source.on(event, listener);
    return this.source.on(event, (details, reason) => {
      if (this.isDetaching || this.isPopUp)
        listener(details, reason, undefined, String.empty);
      else
        setImmediate(() => listener(details, reason, undefined, String.empty));
    });
  }
}
