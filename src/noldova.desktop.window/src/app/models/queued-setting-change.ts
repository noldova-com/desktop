/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class QueuedSettingChange {
  private readonly maySendAsync: () => Promise<boolean>;
  private readonly send: () => Promise<void>;
  private sent: Promise<void> | undefined;

  public readonly isEdit: boolean;

  public constructor(maySendAsync: () => Promise<boolean>, send: () => Promise<void>, isEdit: boolean = false) {
    this.isEdit = isEdit;
    this.maySendAsync = maySendAsync;
    this.send = send;
  }

  public get isSent(): boolean {
    return !Object.isUndefined(this.sent);
  }

  public async runAsync(): Promise<void> {
    if (!Object.isUndefined(this.sent) || await this.maySendAsync())
      await this.sendAsync();
  }

  public sendAsync(): Promise<void> {
    this.sent ??= this.send();
    return this.sent;
  }

  public drop(): void {
    this.sent ??= Promise.resolve();
  }
}
