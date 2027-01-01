/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { PackedEngine } from "../../src/models/packaging/packed-engine.js";
import { ContentHash } from "../../src/services/packages/content-hash.js";

export class PackedEngineFixture {
  public static readonly VERSION: string = "44.9.1";

  public static create(version: string = PackedEngineFixture.VERSION, text: string = "license"): PackedEngine {
    return new PackedEngine(version, new Map(["LICENSE.electron.txt", "LICENSES.chromium.html"].map(t => [t, ContentHash.ofBytes(Buffer.from(text))])));
  }
}
