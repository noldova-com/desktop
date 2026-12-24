/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentNullException } from "@noldova/context.exceptions";
import { JsonException, type JsonValue } from "@noldova/context.json";
import { SecretAction, SecretAnswered, SecretCommand, SecretFailureKind, ShellMethods } from "@noldova/desktop.protocol";

import { CaughtFailure } from "../models/caught-failure.js";
import { Resources } from "../resources.js";
import type { ProtectedStorage } from "./protected-storage.js";
import type { RuntimeCaller } from "./runtime-caller.js";
import type { SecretKeyFile } from "./secret-key-file.js";

export class SecretAnswerer {
  private readonly storage: ProtectedStorage;
  private readonly keyFile: SecretKeyFile;
  private readonly readDeviceAsync: () => Promise<string | null>;
  private readonly runtime: RuntimeCaller;
  private readonly log: (text: string) => void;

  public constructor(
    storage: ProtectedStorage,
    keyFile: SecretKeyFile,
    readDeviceAsync: () => Promise<string | null>,
    runtime: RuntimeCaller,
    log: (text: string) => void) {
    this.storage = storage;
    this.keyFile = keyFile;
    this.readDeviceAsync = readDeviceAsync;
    this.runtime = runtime;
    this.log = log;
  }

  public async answerAsync(payload: JsonValue): Promise<void> {
    let command: SecretCommand;
    try {
      command = SecretCommand.fromJson(payload);
    }
    catch (error) {
      this.log(Resources.formatSecretCommandInvalid(CaughtFailure.expect(error, JsonException).message));
      return;
    }
    const asking = this.runtime.pinnedIfConnected();
    const answer = await this.answerOfAsync(command);
    await asking.callAsync(ShellMethods.secretAnswered, answer.toJson());
  }

  private async answerOfAsync(command: SecretCommand): Promise<SecretAnswered> {
    if (command.action === SecretAction.Device) {
      const device = await this.readDeviceAsync();
      return Object.isNull(device) ? new SecretAnswered(command.call, null, SecretFailureKind.NoDevice) : new SecretAnswered(command.call, device);
    }
    if (!await this.storage.isProtectedAsync())
      return new SecretAnswered(command.call, null, SecretFailureKind.Unprotected);
    const value = command.value;
    ArgumentNullException.throwIfNull(value, Resources.secretValueParameter);
    try {
      return command.action === SecretAction.Encrypt ? await this.encryptAsync(command.call, value)
        : new SecretAnswered(command.call, await this.storage.decryptAsync(Buffer.from(value, Resources.base64Encoding)));
    }
    catch {
      return new SecretAnswered(command.call, null, command.action === SecretAction.Encrypt ? SecretFailureKind.Unprotected : SecretFailureKind.Undecryptable);
    }
  }

  private async encryptAsync(call: number, value: string): Promise<SecretAnswered> {
    const sealed = await this.storage.encryptAsync(value);
    if (await this.keyFile.waitAsync())
      return new SecretAnswered(call, sealed.toString(Resources.base64Encoding));
    this.log(Resources.secretKeyUnwritten);
    return new SecretAnswered(call, null, SecretFailureKind.Unprotected);
  }
}
