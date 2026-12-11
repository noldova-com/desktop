/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type Readable, Writable } from "node:stream";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";

import { Resources } from "../resources.js";
import type { SecretInput } from "./secret-input.js";

const values: WeakMap<SecretInput, string> = new WeakMap<SecretInput, string>();

export class SecretInputVault {
  public static keep(input: SecretInput, value: string): void {
    values.set(input, value);
  }

  public static take(input: SecretInput): string | null {
    const value = values.get(input);
    values.delete(input);
    return Object.isUndefined(value) ? null : value;
  }

  public static write(value: string, stream: Readable | Writable | null | undefined, report: (error: Error) => void): void {
    if (!(stream instanceof Writable))
      throw new ArgumentException(Resources.secretInputStreamNotWritable, Resources.streamParameterName);
    stream.on(Resources.errorEvent, report);
    stream.end(`${value}\n`);
  }
}
