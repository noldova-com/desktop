/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Failure, FailureCode, type QualifiedName, SecretAction, type SecretAnswered, SecretCommand, SecretFailureKind, SecretFailureReason, SecretFailures } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { ISecretBackend } from "../../interfaces/i-secret-backend.js";
import type { EventChannel } from "../../models/event-channel.js";
import { ProductInfo } from "../../models/product-info.js";
import { SecretCall } from "../../models/secret-call.js";
import { SecretStore } from "../../models/secret-store.js";
import { SecretTarget } from "../../models/secret-target.js";
import { SecretWrite } from "../../models/secret-write.js";
import { Resources } from "../../resources.js";
import type { SecretTable } from "./secret-table.js";

export class MachineSecretBackend implements ISecretBackend {
  private readonly channel: EventChannel | null;
  private readonly answerLimit: number;
  private readonly platform: string;
  private readonly calls: Map<number, SecretCall> = new Map();
  private readonly writes: Map<string, SecretWrite> = new Map();
  private target: SecretTarget | null = null;
  private table: SecretTable | null = null;
  private device: Promise<string> | null = null;
  private nextCall: number = 1;

  public constructor(channel: EventChannel | null = null, answerLimit: number = Resources.secretAnswerLimit, platform: string = process.platform) {
    this.channel = channel;
    this.answerLimit = answerLimit;
    this.platform = platform;
  }

  public open(table: SecretTable): void {
    this.table = table;
  }

  public async saveAsync(name: QualifiedName, value: string, signal: AbortSignal | null = null): Promise<void> {
    await this.writeInOrderAsync(name, signal, async findNewer => {
      const queued = findNewer();
      if (!Object.isNull(queued))
        return queued;
      const store = await this.requireStoreAsync();
      const ciphertext = await this.commandAsync(SecretAction.Encrypt, value, name);
      const newer = findNewer();
      if (Object.isNull(newer))
        await store.table.saveAsync(store.device, name, ciphertext);
      return newer;
    });
  }

  public async readAsync(name: QualifiedName): Promise<string | null> {
    const store = await this.requireStoreAsync();
    const ciphertext = store.table.read(store.device, name);
    return Object.isNull(ciphertext) ? null : await this.commandAsync(SecretAction.Decrypt, ciphertext, name);
  }

  public async removeAsync(name: QualifiedName, signal: AbortSignal | null = null): Promise<void> {
    await this.writeInOrderAsync(name, signal, async findNewer => {
      const store = await this.requireStoreAsync();
      findNewer();
      await store.table.removeAsync(store.device, name);
      return null;
    });
  }

  public async isSetAsync(name: QualifiedName): Promise<boolean> {
    const store = await this.requireStoreAsync();
    return !Object.isNull(store.table.read(store.device, name));
  }

  public answer(connection: number, answered: SecretAnswered): void {
    const call = this.calls.get(answered.call);
    if (Object.isUndefined(call) || call.connection !== connection)
      return;
    this.calls.delete(answered.call);
    if (!Object.isNull(answered.value))
      call.complete(answered.value);
    else if (!Object.isNull(answered.failure))
      call.fail(this.failureOf(answered.failure, call.action, call.name));
  }

  public check(connection: number | null): void {
    const channel = this.channel;
    const target = Object.isNull(connection) || Object.isNull(channel) ? null : new SecretTarget(connection, channel);
    if (target?.connection === this.target?.connection)
      return;
    const calls = [...this.calls.values()];
    this.calls.clear();
    for (const call of calls)
      call.fail(MachineSecretBackend.needsApp());
    this.target = target;
  }

  public readDeviceAsync(): Promise<string> {
    this.device ??= this.commandAsync(SecretAction.Device, null, null).catch((error: unknown) => {
      this.device = null;
      throw error;
    });
    return this.device;
  }

  private async writeInOrderAsync(
    name: QualifiedName, signal: AbortSignal | null, write: (findNewer: () => SecretWrite | null) => Promise<SecretWrite | null>
  ): Promise<void> {
    const key = name.text;
    const earlier = this.writes.get(key);
    const findNewer = (): SecretWrite | null => {
      if (entry.isEnded)
        throw new MethodFailureException(new Failure(FailureCode.Cancelled, Resources.cancelled));
      return entry.newer;
    };
    const written: Promise<SecretWrite | null> = (earlier?.settled ?? Promise.resolve()).then(() => write(findNewer));
    const result: Promise<void> = written.then(t => t?.result);
    const entry: SecretWrite = new SecretWrite(result, written.then(() => undefined, () => undefined), signal);
    if (!Object.isUndefined(earlier))
      entry.follow(earlier);
    this.writes.set(key, entry);
    try {
      await result;
    }
    finally {
      if (this.writes.get(key) === entry)
        this.writes.delete(key);
    }
  }

  private async requireStoreAsync(): Promise<SecretStore> {
    const table = this.table;
    if (Object.isNull(table))
      throw MachineSecretBackend.needsApp();
    return new SecretStore(table, await this.readDeviceAsync());
  }

  private commandAsync(action: SecretAction, value: string | null, name: QualifiedName | null): Promise<string> {
    const target = this.target;
    if (Object.isNull(target))
      return Promise.reject(MachineSecretBackend.needsApp());
    const command = new SecretCommand(this.nextCall, action, value);
    this.nextCall += 1;
    const wait = Promise.withResolvers<string>();
    const call = new SecretCall(target.connection, action, name, wait);
    if (action === SecretAction.Device)
      call.expireAfter(setTimeout(() => this.giveUp(command.call, call), this.answerLimit));
    this.calls.set(command.call, call);
    target.channel.publishTo(target.connection, null, command.toJson());
    return wait.promise;
  }

  private giveUp(id: number, call: SecretCall): void {
    this.calls.delete(id);
    call.fail(MachineSecretBackend.unavailable(SecretFailureReason.NotConnected, Resources.formatSecretsNotAnswered(ProductInfo.current.name)));
  }

  private failureOf(kind: SecretFailureKind, action: SecretAction, name: QualifiedName | null): MethodFailureException {
    switch (kind) {
      case SecretFailureKind.NoDevice:
        return MachineSecretBackend.unavailable(SecretFailureReason.NoDevice, Resources.formatSecretsNoDevice(ProductInfo.current.name));
      case SecretFailureKind.Unprotected:
        return MachineSecretBackend.unavailable(SecretFailureReason.Unprotected, action === SecretAction.Decrypt
          ? Resources.formatSecretUnreadable(ProductInfo.current.name, String(name)) : Resources.formatSecretsUnprotected(ProductInfo.current.name, this.platform));
      default:
        return MachineSecretBackend.unavailable(SecretFailureReason.Undecryptable, Resources.formatSecretUndecryptable(String(name)));
    }
  }

  private static needsApp(): MethodFailureException {
    return MachineSecretBackend.unavailable(SecretFailureReason.NotConnected, Resources.formatSecretsNeedApp(ProductInfo.current.name));
  }

  private static unavailable(reason: SecretFailureReason, message: string): MethodFailureException {
    return new MethodFailureException(new Failure(FailureCode.Unavailable, message, SecretFailures.detailsOf(reason)));
  }
}
