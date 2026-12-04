/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DatabaseSync } from "node:sqlite";

import "@noldova/context.core";
import { MigratedDatabase } from "@noldova/desktop.runtime";

export class MemoryDatabaseFixture extends MigratedDatabase {
  public constructor() {
    super(new DatabaseSync(":memory:"), []);
  }
}
