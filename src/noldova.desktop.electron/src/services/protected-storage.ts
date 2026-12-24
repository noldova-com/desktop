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

  public constructor(storage: ISecretStorageHost, platform: string) {
    this.storage = storage;
    this.platform = platform;
  }

  public async isProtectedAsync(): Promise<boolean> {
    const isLinux = this.platform === Resources.linuxPlatform;
    if (!await this.storage.isAsyncEncryptionAvailable() || (isLinux && Resources.unprotectedStorageBackends.includes(this.storage.getSelectedStorageBackend())))
      return false;
    try {
      const sealed = await this.storage.encryptStringAsync(Resources.storageProbeText);
      return !isLinux || !sealed.toString(Resources.latin1Encoding).startsWith(Resources.fixedKeyMark);
    }
    catch {
      return false;
    }
  }

  public encryptAsync(text: string): Promise<Buffer> {
    return this.storage.encryptStringAsync(text);
  }

  public async decryptAsync(sealed: Buffer): Promise<string> {
    return (await this.storage.decryptStringAsync(sealed)).result;
  }
}
