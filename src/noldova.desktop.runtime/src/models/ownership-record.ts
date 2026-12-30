/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { UpdateProcess } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";

export class OwnershipRecord {
  public readonly process: UpdateProcess;
  public readonly user: number;
  public readonly program: string;
  public readonly folder: string;
  public readonly lock: string;
  public readonly generation: string;

  public constructor(process: UpdateProcess, user: number, program: string, folder: string, lock: string, generation: string) {
    this.process = process;
    this.user = user;
    this.program = program;
    this.folder = folder;
    this.lock = lock;
    this.generation = generation;
  }

  public static fromJson(value: unknown): OwnershipRecord {
    const fields = JsonReader.fromValue(value);
    return new OwnershipRecord(
      UpdateProcess.fromJson(fields.readValue(Resources.processField)),
      fields.readInteger(Resources.userField),
      fields.readNonBlankString(Resources.programField),
      fields.readNonBlankString(Resources.folderField),
      fields.readNonBlankString(Resources.lockField),
      fields.readNonBlankString(Resources.generationField));
  }

  public toJson(): JsonObject {
    return {
      [Resources.processField]: this.process.toJson(),
      [Resources.userField]: this.user,
      [Resources.programField]: this.program,
      [Resources.folderField]: this.folder,
      [Resources.lockField]: this.lock,
      [Resources.generationField]: this.generation
    };
  }
}
