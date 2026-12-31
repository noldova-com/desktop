/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { MicrophoneEventKind } from "../enums/microphone-event-kind.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class MicrophoneEvent {
  private static readonly KINDS: readonly MicrophoneEventKind[] = Object.values(MicrophoneEventKind);
  private static readonly FIELDS: readonly string[] = [Resources.kindField, Resources.attemptField, Resources.windowField, Resources.samplesField];

  public readonly kind: MicrophoneEventKind;
  public readonly attempt: number;
  public readonly window: number;
  public readonly samples: string;

  public constructor(kind: MicrophoneEventKind, attempt: number, window: number, samples: string = String.empty) {
    if (!Number.isInteger(attempt) || attempt <= 0)
      throw new ArgumentOutOfRangeException(Resources.attemptField, attempt, Resources.attemptInvalid);
    if (!Number.isInteger(window) || window <= 0)
      throw new ArgumentOutOfRangeException(Resources.windowField, window, Resources.windowInvalid);
    if (samples.length > Resources.maximumSamplesLength || (samples.length > 0) !== (kind === MicrophoneEventKind.Heard))
      throw new ArgumentOutOfRangeException(Resources.samplesField, samples.length, Resources.samplesInvalid);

    this.kind = kind;
    this.attempt = attempt;
    this.window = window;
    this.samples = samples;
  }

  public static fromJson(value: unknown, path?: string): MicrophoneEvent {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, MicrophoneEvent.FIELDS);
    return WireContract.create(reader, () => new MicrophoneEvent(
      reader.readOneOf(Resources.kindField, MicrophoneEvent.KINDS),
      reader.readInteger(Resources.attemptField),
      reader.readInteger(Resources.windowField),
      reader.hasField(Resources.samplesField) ? reader.readString(Resources.samplesField) : String.empty));
  }

  public toJson(): JsonObject {
    return {
      [Resources.kindField]: this.kind,
      [Resources.attemptField]: this.attempt,
      [Resources.windowField]: this.window,
      ...this.samples === String.empty ? {} : { [Resources.samplesField]: this.samples }
    };
  }
}
