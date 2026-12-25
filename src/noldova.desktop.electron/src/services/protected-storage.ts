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
  private asked: Promise<boolean> | null = null;
  private limited: Promise<boolean> | null = null;

  public constructor(storage: ISecretStorageHost, platform: string, answerLimit: number = Resources.keyringAnswerLimit) {
    this.storage = storage;
    this.platform = platform;
    this.answerLimit = answerLimit;
  }

  public get backend(): string {
    return this.storage.getSelectedStorageBackend();
  }

  public isProtectedAsync(): Promise<boolean> {
    this.asked ??= this.askAsync().finally(() => {
      this.asked = null;
      this.limited = null;
    });
    return this.asked;
  }

  public isProtectedInTimeAsync(): Promise<boolean> {
    this.limited ??= this.limitAsync(this.isProtectedAsync());
    return this.limited;
  }

  public encryptAsync(text: string): Promise<Buffer> {
    return this.storage.encryptStringAsync(text);
  }

  public async decryptAsync(sealed: Buffer): Promise<string> {
    return (await this.storage.decryptStringAsync(sealed)).result;
  }

  private async limitAsync(answer: Promise<boolean>): Promise<boolean> {
    const limit = Promise.withResolvers<boolean>();
    const timer = setTimeout(() => limit.resolve(false), this.answerLimit);
    try {
      return await Promise.race([answer, limit.promise]);
    }
    finally {
      clearTimeout(timer);
    }
  }

  private async askAsync(): Promise<boolean> {
    const isLinux = this.platform === Resources.linuxPlatform;
    try {
      if (!await this.storage.isAsyncEncryptionAvailable() || (isLinux && Resources.unprotectedStorageBackends.includes(this.backend)))
        return false;
      const sealed = await this.storage.encryptStringAsync(Resources.storageProbeText);
      return !isLinux || !sealed.toString(Resources.latin1Encoding).startsWith(Resources.fixedKeyMark);
    }
    catch {
      return false;
    }
  }
}
