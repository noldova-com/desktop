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

  public get isProtected(): boolean {
    return this.storage.isEncryptionAvailable()
      && (this.platform !== Resources.linuxPlatform || !Resources.unprotectedStorageBackends.includes(this.storage.getSelectedStorageBackend()));
  }

  public encrypt(text: string): Buffer {
    return this.storage.encryptString(text);
  }

  public decrypt(sealed: Buffer): string {
    return this.storage.decryptString(sealed);
  }
}
