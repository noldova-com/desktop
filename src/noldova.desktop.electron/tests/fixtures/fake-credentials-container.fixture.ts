/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class FakeCredentialsContainer {
  public static readonly READS: string[] = [];
  public static answer: PromiseWithResolvers<string> = Promise.withResolvers<string>();

  public get(options?: object | null): Promise<string> {
    return FakeCredentialsContainer.answerAsync(options);
  }

  public create(options?: object | null): Promise<string> {
    return FakeCredentialsContainer.answerAsync(options);
  }

  private static answerAsync(options?: object | null): Promise<string> {
    if (Object.isNullOrUndefined(options) || typeof options !== "object")
      return Promise.resolve("no options");
    const names = ["mediation", "password", "publicKey", "signal"];
    const values = names.map((t): unknown => {
      FakeCredentialsContainer.READS.push(t);
      return Reflect.get(options, t);
    });
    const signal = values.find(t => t instanceof AbortSignal);
    if (Object.isUndefined(signal))
      return FakeCredentialsContainer.answer.promise;
    const ended = new Promise<string>((_resolve, reject) => {
      const end = (): void => reject(Object(signal.reason));
      if (signal.aborted)
        end();
      else
        signal.addEventListener("abort", end);
    });
    return Promise.race([FakeCredentialsContainer.answer.promise, ended]);
  }
}
