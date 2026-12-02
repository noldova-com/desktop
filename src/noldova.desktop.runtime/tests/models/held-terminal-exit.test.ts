/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { HeldTerminalEnd } from "../../src/models/held-terminal-end.js";
import { HeldTerminalExit } from "../../src/models/held-terminal-exit.js";
import { HeldTerminalName } from "../../src/models/held-terminal-name.js";

@TestClass
export class HeldTerminalExitTests {
  @TestMethod
  public readsBackTheTerminalAndItsExit(): void {
    const exit = new HeldTerminalExit(new HeldTerminalName("notes", "shell-1"), HeldTerminalEnd.from({ exitCode: 2 }));

    const read = HeldTerminalExit.fromJson(JSON.parse(JSON.stringify(exit.toJson())));

    Assert.areEqual("notes", read.name.moduleId);
    Assert.areEqual("shell-1", read.name.key);
    Assert.areEqual(2, read.exit.exitCode);
    Assert.isUndefined(read.exit.signal);
  }
}
