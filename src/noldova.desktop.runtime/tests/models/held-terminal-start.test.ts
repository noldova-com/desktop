/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { HeldTerminalName } from "../../src/models/held-terminal-name.js";
import { HeldTerminalStart } from "../../src/models/held-terminal-start.js";

@TestClass
export class HeldTerminalStartTests {
  @TestMethod
  public readsBackWhatItWrites(): void {
    const start = new HeldTerminalStart(new HeldTerminalName("notes", "shell-1"), "file:///pty/lib/index.js", "C:\\Windows\\System32\\cmd.exe", [],
      "cmd.exe /k", 80, 24, "C:\\Users", { PATH: "C:\\Windows", TERM: "xterm" }, true);

    const read = HeldTerminalStart.fromJson(JSON.parse(JSON.stringify(start.toJson())));

    Assert.areEqual(JSON.stringify(start.toJson()), JSON.stringify(read.toJson()));
    Assert.areEqual("cmd.exe /k", read.commandLine);
    Assert.areEqual("C:\\Windows", read.environment["PATH"]);
    Assert.isTrue(read.inheritsCursor);
  }

  @TestMethod
  public refusesAnEnvironmentValueThatIsNotText(): void {
    const json = { ...new HeldTerminalStart(new HeldTerminalName("notes", "shell-1"), "file:///pty/lib/index.js", "/bin/bash", ["-l"], null, 80, 24, "/home",
      {}, false).toJson(), environment: { HOME: 1 } };

    Assert.throws(() => HeldTerminalStart.fromJson(json), JsonException);
  }
}
