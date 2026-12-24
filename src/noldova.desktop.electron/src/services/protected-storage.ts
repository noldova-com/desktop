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

  public constructor(storage: ISecretStorageHost, platform: string, answerLimit: number = Resources.keyringAnswerLimit) {
    this.storage = storage;
    this.platform = platform;
    this.answerLimit = answerLimit;
  }

  public isProtectedAsync(): Promise<boolean> {
    if (!Object.isNull(this.asked))
      return this.asked;
    const answer = this.askAsync();
    const limit = Promise.withResolvers<boolean>();
    const timer = setTimeout(() => limit.resolve(false), this.answerLimit);
    void answer.then(() => {
      clearTimeout(timer);
      this.asked = null;
    });
    this.asked = Promise.race([answer, limit.promise]);
    return this.asked;
  }

  public encryptAsync(text: string): Promise<Buffer> {
    return this.storage.encryptStringAsync(text);
  }

  public async decryptAsync(sealed: Buffer): Promise<string> {
    return (await this.storage.decryptStringAsync(sealed)).result;
  }

  private async askAsync(): Promise<boolean> {
    const isLinux = this.platform === Resources.linuxPlatform;
    try {
      if (!await this.storage.isAsyncEncryptionAvailable() || (isLinux && Resources.unprotectedStorageBackends.includes(this.storage.getSelectedStorageBackend())))
        return false;
      const sealed = await this.storage.encryptStringAsync(Resources.storageProbeText);
      return !isLinux || !sealed.toString(Resources.latin1Encoding).startsWith(Resources.fixedKeyMark);
    }
    catch {
      return false;
    }
  }
}
