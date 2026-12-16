/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { CommandRun, Failure, FailureCode } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { IMethodHandler } from "../../interfaces/i-method-handler.js";
import { RequestContext } from "../../models/request-context.js";
import { Resources } from "../../resources.js";
import type { CommandRegistry } from "../registry/command-registry.js";

export class RunCommandMethod implements IMethodHandler {
  private readonly commands: CommandRegistry;

  public constructor(commands: CommandRegistry) {
    this.commands = commands;
  }

  public async handleAsync(context: RequestContext): Promise<JsonValue> {
    const run = CommandRun.fromJson(context.payload);
    const command = this.commands.find(run.name);
    if (Object.isUndefined(command))
      throw new MethodFailureException(new Failure(FailureCode.NotFound, Resources.formatCommandNotFound(run.name.text)));
    if (!command.info.isEnabled)
      throw new MethodFailureException(new Failure(FailureCode.Unavailable, Resources.formatCommandNotEnabled(run.name.text)));
    const stopping = new AbortController();
    const stopped = Promise.withResolvers<never>();
    const withdrawal = this.commands.onWithdrawn(run.name, () => {
      stopping.abort();
      setImmediate(() => stopped.reject(new MethodFailureException(new Failure(FailureCode.Unavailable, Resources.formatModuleStopped(run.name.owner)))));
    });
    const cancel = (): void => stopped.reject(new MethodFailureException(new Failure(FailureCode.Cancelled, Resources.cancelled)));
    context.signal.addEventListener(Resources.abortEvent, cancel, { once: true });
    const signal = AbortSignal.any([context.signal, stopping.signal]);
    try {
      if (context.signal.aborted)
        cancel();
      return await Promise.race([
        command.handler.handleAsync(new RequestContext(context.client, run.commandArguments, signal, context.connection, context.window, null, context.windowKey)),
        stopped.promise
      ]);
    }
    finally {
      withdrawal[Symbol.dispose]();
      context.signal.removeEventListener(Resources.abortEvent, cancel);
    }
  }
}
