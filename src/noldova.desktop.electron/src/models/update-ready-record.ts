/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type JsonObject, JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class UpdateReadyRecord {
  public readonly version: string;
  public readonly file: string;
  public readonly sha512: string;
  public readonly isNotified: boolean;
  public readonly signature: string | null;

  public constructor(version: string, file: string, sha512: string, isNotified: boolean, signature: string | null) {
    this.version = version;
    this.file = file;
    this.sha512 = sha512;
    this.isNotified = isNotified;
    this.signature = signature;
  }

  public static fromJson(value: unknown): UpdateReadyRecord {
    const reader = JsonReader.fromValue(value);
    return new UpdateReadyRecord(
      reader.readNonBlankString(Resources.updateVersionField),
      reader.readNonBlankString(Resources.updateFileField),
      reader.readNonBlankString(Resources.updateSha512Field),
      reader.readBoolean(Resources.updateNotifiedField),
      reader.hasField(Resources.updateSignatureField) ? reader.readNullableString(Resources.updateSignatureField) : null);
  }

  public notified(): UpdateReadyRecord {
    return new UpdateReadyRecord(this.version, this.file, this.sha512, true, this.signature);
  }

  public at(file: string): UpdateReadyRecord {
    return new UpdateReadyRecord(this.version, file, this.sha512, this.isNotified, this.signature);
  }

  public toJson(): JsonObject {
    return {
      [Resources.updateVersionField]: this.version,
      [Resources.updateFileField]: this.file,
      [Resources.updateSha512Field]: this.sha512,
      [Resources.updateNotifiedField]: this.isNotified,
      [Resources.updateSignatureField]: this.signature
    };
  }
}
