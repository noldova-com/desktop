/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { Failure, FailureCode, type QualifiedName, Response, ShellMethods } from "@noldova/desktop.protocol";
import { ConnectionException } from "@noldova/desktop.runtime";

import type { IRuntimeConnection } from "../interfaces/i-runtime-connection.js";
import { Resources } from "../resources.js";

export class RuntimeCaller {
  private static readonly SETTING_METHODS: readonly QualifiedName[] = [ShellMethods.setSetting, ShellMethods.resetSetting];

  private readonly readConnection: () => IRuntimeConnection | null;
  private readonly settingAnswers: Set<Promise<Response>> = new Set();

  public constructor(readConnection: () => IRuntimeConnection | null) {
    this.readConnection = readConnection;
  }

  public get isConnected(): boolean {
    return this.readConnection()?.isConnected === true;
  }

  public pinned(): RuntimeCaller {
    const connection = this.readConnection();
    return new RuntimeCaller(() => connection);
  }

  public pinnedIfConnected(): RuntimeCaller {
    return Object.isNull(this.readConnection()) ? this : this.pinned();
  }

  public callAsync(method: QualifiedName, payload: JsonValue, window?: number, signal?: AbortSignal, page?: number, timeout?: number,
    windowKey?: string): Promise<Response> {
    const answer = this.sendAsync(method, payload, window, signal, page, timeout, windowKey);
    if (RuntimeCaller.SETTING_METHODS.some(t => t.equals(method))) {
      const forget = (): void => void this.settingAnswers.delete(answer);
      this.settingAnswers.add(answer);
      answer.then(forget, forget);
    }
    return answer;
  }

  public async settingsAnsweredAsync(timeout: number): Promise<void> {
    const limit = Promise.withResolvers<void>();
    const timer = setTimeout(() => limit.resolve(), timeout);
    await Promise.race([Promise.allSettled(this.settingAnswers), limit.promise]);
    clearTimeout(timer);
  }

  private async sendAsync(method: QualifiedName, payload: JsonValue, window?: number, signal?: AbortSignal, page?: number, timeout?: number,
    windowKey?: string): Promise<Response> {
    const connection = this.readConnection();
    if (Object.isNull(connection))
      return Response.failure(null, new Failure(FailureCode.Disconnected, Resources.runtimeNotConnected));
    try {
      return await connection.callAsync(method, payload, timeout, signal, window, page, windowKey);
    }
    catch (error) {
      if (!(error instanceof ConnectionException))
        throw error;
      return Response.failure(null, new Failure(connection.isConnected ? FailureCode.Unavailable : FailureCode.Disconnected, error.message));
    }
  }
}
