/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject, JsonReader } from "@noldova/context.json";

import { Resources } from "../../resources.ts";

export class PackedEngine {
  public readonly version: string;
  public readonly licenses: ReadonlyMap<string, string>;

  public constructor(version: string, licenses: ReadonlyMap<string, string>) {
    this.version = version;
    this.licenses = licenses;
  }

  public static read(engine: JsonReader): PackedEngine {
    const licenses = engine.readObject(Resources.packedEngineLicensesField);
    return new PackedEngine(engine.readString(Resources.packedEngineVersionField), new Map([...Resources.engineLicenses.values()].map(t => [t, licenses.readString(t)])));
  }

  public get startedVersion(): string {
    return this.version.replace(Resources.versionMetadataPattern, String.empty);
  }

  public toJSON(): JsonObject {
    return { [Resources.packedEngineVersionField]: this.version, [Resources.packedEngineLicensesField]: Object.fromEntries(this.licenses) };
  }
}
