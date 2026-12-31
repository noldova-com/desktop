/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ISecretStorageHost } from "../interfaces/i-secret-storage-host.js";
import { Resources } from "../resources.js";

export class ProtectedStorage {
  private readonly storage: ISecretStorageHost;
  private readonly platform: string;
  private readonly answerLimit: number;
  private asked: Promise<boolean | null> | null = null;
  private limited: Promise<boolean | null> | null = null;

  public constructor(storage: ISecretStorageHost, platform: string, answerLimit: number = Resources.keyringAnswerLimit) {
    this.storage = storage;
    this.platform = platform;
    this.answerLimit = answerLimit;
  }

  public get backend(): string {
    return this.storage.getSelectedStorageBackend();
  }

  public async isProtectedAsync(): Promise<boolean> {
    return await this.askAsync() === true;
  }

  public async readKeyMarkAsync(): Promise<string | null> {
    try {
      return await this.readAsync();
    }
    catch {
      return null;
    }
  }

  public async isProtectedInTimeAsync(): Promise<boolean> {
    return await this.answerInTimeAsync() === true;
  }

  public async isUnprotectedInTimeAsync(): Promise<boolean> {
    return await this.answerInTimeAsync() === false;
  }

  public encryptAsync(text: string): Promise<Buffer> {
    return this.storage.encryptStringAsync(text);
  }

  public async decryptAsync(sealed: Buffer): Promise<string> {
    return (await this.storage.decryptStringAsync(sealed)).result;
  }

  private askAsync(): Promise<boolean | null> {
    this.asked ??= this.readAsync().then(t => !Object.isNull(t), () => null).finally(() => {
      this.asked = null;
      this.limited = null;
    });
    return this.asked;
  }

  private async readAsync(): Promise<string | null> {
    return await this.storage.isAsyncEncryptionAvailable() ? await this.probeAsync() : null;
  }

  private answerInTimeAsync(): Promise<boolean | null> {
    this.limited ??= this.limitAsync(this.askAsync());
    return this.limited;
  }

  private async limitAsync(answer: Promise<boolean | null>): Promise<boolean | null> {
    const limit = Promise.withResolvers<null>();
    const timer = setTimeout(() => limit.resolve(null), this.answerLimit);
    try {
      return await Promise.race([answer, limit.promise]);
    }
    finally {
      clearTimeout(timer);
    }
  }

  private async probeAsync(): Promise<string | null> {
    const sealed = await this.storage.encryptStringAsync(Resources.storageProbeText);
    const mark = sealed.toString(Resources.latin1Encoding).slice(0, Resources.fixedKeyMark.length);
    return this.platform === Resources.linuxPlatform && mark === Resources.fixedKeyMark ? null : mark;
  }
}
