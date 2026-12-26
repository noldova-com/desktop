/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IOpenedSecret, ISecretStorageHost } from "@noldova/desktop.electron";

export class FakeSecretStorageHost implements ISecretStorageHost {
  public static readonly SEAL: string = "sealed:";
  public static readonly FIXED_KEY_SEAL: string = "v10:";
  private static readonly PROBE: string = "probe";

  public isAvailable: boolean = true;
  public answer: Promise<boolean> | null = null;
  public hasFixedKey: boolean = false;
  public keyMark: string = "v11";
  public probes: number = 0;
  public asks: number = 0;
  public backend: string = "gnome_libsecret";
  public encryptFailure: Error | null = null;
  public saveFailure: Error | null = null;
  public onDecrypt: () => void = () => undefined;
  public readonly encrypted: string[] = [];
  public readonly decrypted: string[] = [];

  public isAsyncEncryptionAvailable(): Promise<boolean> {
    this.asks += 1;
    return this.answer ?? Promise.resolve(this.isAvailable);
  }

  public getSelectedStorageBackend(): string {
    return this.backend;
  }

  public async encryptStringAsync(plainText: string): Promise<Buffer> {
    if (!Object.isNull(this.encryptFailure))
      throw this.encryptFailure;
    if (plainText === FakeSecretStorageHost.PROBE) {
      this.probes += 1;
      return Buffer.from((this.hasFixedKey ? FakeSecretStorageHost.FIXED_KEY_SEAL : this.keyMark) + plainText);
    }
    if (Object.isNull(this.saveFailure))
      this.encrypted.push(plainText);
    else
      throw this.saveFailure;
    return Buffer.from((this.hasFixedKey ? FakeSecretStorageHost.FIXED_KEY_SEAL : FakeSecretStorageHost.SEAL) + plainText);
  }

  public async decryptStringAsync(encrypted: Buffer): Promise<IOpenedSecret> {
    const text = encrypted.toString();
    if (!text.startsWith(FakeSecretStorageHost.SEAL))
      throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptStringAsync.");
    const plainText = text.slice(FakeSecretStorageHost.SEAL.length);
    this.decrypted.push(plainText);
    this.onDecrypt();
    return { result: plainText };
  }
}
