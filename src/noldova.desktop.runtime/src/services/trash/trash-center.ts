/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Failure, FailureCode, type TrashAnswered, TrashCommand, TrashFailureKind } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { IModuleTrash } from "../../interfaces/i-module-trash.js";
import type { EventChannel } from "../../models/event-channel.js";
import { ProductInfo } from "../../models/product-info.js";
import { TrashCall } from "../../models/trash-call.js";
import { Resources } from "../../resources.js";

export class TrashCenter implements IModuleTrash {
  private readonly channel: EventChannel | null;
  private readonly calls: Map<number, TrashCall> = new Map();
  private connection: number | null = null;
  private nextCall: number = 1;

  public constructor(channel: EventChannel | null = null) {
    this.channel = channel;
  }

  public check(connection: number | null): void {
    if (connection === this.connection)
      return;
    const calls = [...this.calls.values()];
    this.calls.clear();
    for (const call of calls)
      call.fail(TrashCenter.fail(FailureCode.Unavailable, Resources.formatTrashNotAnswered(ProductInfo.current.name)));
    this.connection = connection;
  }

  public moveAsync(folder: string, name: string): Promise<void> {
    const { channel, connection } = this;
    if (Object.isNull(channel) || Object.isNull(connection))
      return Promise.reject(TrashCenter.fail(FailureCode.Unavailable, Resources.formatTrashNeedsApp(ProductInfo.current.name)));
    const command = new TrashCommand(this.nextCall, folder, name);
    this.nextCall += 1;
    const wait = Promise.withResolvers<void>();
    this.calls.set(command.call, new TrashCall(connection, wait));
    channel.publishTo(connection, null, command.toJson());
    return wait.promise;
  }

  public answer(connection: number, answered: TrashAnswered): void {
    const call = this.calls.get(answered.call);
    if (Object.isUndefined(call) || call.connection !== connection)
      return;
    this.calls.delete(answered.call);
    if (Object.isNull(answered.failure))
      call.complete();
    else
      call.fail(TrashCenter.failureOf(answered.failure));
  }

  private static failureOf(kind: TrashFailureKind): MethodFailureException {
    switch (kind) {
      case TrashFailureKind.Missing:
        return TrashCenter.fail(FailureCode.NotFound, Resources.trashItemMissing);
      case TrashFailureKind.Unsafe:
        return TrashCenter.fail(FailureCode.InvalidParams, Resources.trashItemUnsafe);
      default:
        return TrashCenter.fail(FailureCode.Unavailable, Resources.trashItemRefused);
    }
  }

  private static fail(code: FailureCode, message: string): MethodFailureException {
    return new MethodFailureException(new Failure(code, message));
  }
}
