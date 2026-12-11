/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type Readable, Writable } from "node:stream";
import { inspect } from "node:util";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";

import { Resources } from "../resources.js";

export class SecretInput {
  private static readonly values: WeakMap<SecretInput, string> = new WeakMap<SecretInput, string>();

  public constructor(value: string) {
    ArgumentException.throwIfNullOrWhitespace(value, Resources.valueParameterName);
    if (Resources.secretInputBreakPattern.test(value))
      throw new ArgumentException(Resources.secretInputBreak, Resources.valueParameterName);

    SecretInput.values.set(this, value);
  }

  public writeTo(stream: Readable | Writable | null | undefined, report: (error: Error) => void): void {
    if (!(stream instanceof Writable))
      throw new ArgumentException(Resources.secretInputStreamNotWritable, Resources.streamParameterName);
    stream.on(Resources.errorEvent, report);
    stream.end(`${String(SecretInput.values.get(this))}\n`);
  }

  public toJSON(): string {
    return Resources.hiddenSecretInput;
  }

  public [inspect.custom](): string {
    return Resources.hiddenSecretInput;
  }
}
