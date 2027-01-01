/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader, type JsonObject } from "@noldova/context.json";
import { WireContract } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";
import { HeldTerminalRecord } from "./held-terminal-record.js";
import { OutputReplay } from "./output-replay.js";

export class HeldTerminalAttachment {
  private static readonly FIELDS: readonly string[] = [Resources.terminalField, Resources.replayField, Resources.isTruncatedField, Resources.sequenceField,
    Resources.inHostField];

  public readonly record: HeldTerminalRecord;
  public readonly replay: OutputReplay;
  public readonly sequence: number;
  public readonly hostId: string;

  public constructor(record: HeldTerminalRecord, replay: OutputReplay, sequence: number, hostId: string) {
    this.record = record;
    this.replay = replay;
    this.sequence = sequence;
    this.hostId = hostId;
  }

  public static fromJson(value: unknown): HeldTerminalAttachment {
    const reader = JsonReader.fromValue(value);
    WireContract.requireKnownFields(reader, HeldTerminalAttachment.FIELDS);
    return WireContract.create(reader, () => new HeldTerminalAttachment(HeldTerminalRecord.fromJson(reader.readValue(Resources.terminalField)),
      new OutputReplay(reader.readString(Resources.replayField), reader.readBoolean(Resources.isTruncatedField)), reader.readInteger(Resources.sequenceField),
      reader.readNonBlankString(Resources.inHostField)));
  }

  public toJson(): JsonObject {
    return { [Resources.terminalField]: this.record.toJson(), [Resources.replayField]: this.replay.text, [Resources.isTruncatedField]: this.replay.isTruncated,
      [Resources.sequenceField]: this.sequence, [Resources.inHostField]: this.hostId };
  }
}
