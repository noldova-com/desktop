/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject, JsonValue } from "@noldova/context.json";
import { Failure, FailureCode, type QualifiedName, Response, ShellMethods, WindowStateWrite } from "@noldova/desktop.protocol";

import { FakeRuntimeConnection } from "./fake-runtime-connection.fixture.js";

export class HeldLayoutConnection extends FakeRuntimeConnection {
  private readonly held: ((isKept: boolean) => void)[] = [];

  public get isHolding(): boolean {
    return this.held.length > 0;
  }

  public override callAsync(method: QualifiedName, payload: JsonValue): Promise<Response> {
    if (method.text !== ShellMethods.writeWindowLayout.text)
      return super.callAsync(method, payload);
    return new Promise(resolve => {
      this.held.push(isKept => {
        if (isKept)
          this.keep(WindowStateWrite.fromJson(payload));
        resolve(isKept ? Response.success("r", null) : Response.failure("r", new Failure(FailureCode.Internal, "The database is busy.")));
      });
    });
  }

  public settle(isKept: boolean): void {
    this.held.shift()?.(isKept);
  }

  public seed(device: string, window: string, layout: JsonObject): void {
    this.states.set(HeldLayoutConnection.nameOf(device, window), layout);
  }

  private keep(write: WindowStateWrite): void {
    this.seed(write.key.device, write.key.window, write.value);
  }

  private static nameOf(device: string, window: string): string {
    return `${ShellMethods.writeWindowLayout.member}:${device}:${window}`;
  }
}
