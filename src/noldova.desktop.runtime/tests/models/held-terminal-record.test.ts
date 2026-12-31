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

import { HeldTerminalEnd } from "../../src/models/held-terminal-end.js";
import { HeldTerminalRecord } from "../../src/models/held-terminal-record.js";

@TestClass
export class HeldTerminalRecordTests {
  @TestMethod
  public readsBackWhatItWritesWithAndWithoutAnExit(): void {
    const started = new Date("2026-12-01T10:00:00.000Z");
    const ended = new HeldTerminalRecord("shell-1", "/bin/bash", 42, started, 80, 24, new HeldTerminalEnd(0, undefined), false);
    const signalled = new HeldTerminalRecord("shell-2", "/bin/zsh", 43, started, 100, 30, new HeldTerminalEnd(undefined, 9), false);
    const running = new HeldTerminalRecord("shell-3", "cmd.exe", 44, started, 120, 40, null, true);

    const readEnded = HeldTerminalRecord.fromJson(JSON.parse(JSON.stringify(ended.toJson())));
    const readSignalled = HeldTerminalRecord.fromJson(JSON.parse(JSON.stringify(signalled.toJson())));
    const readRunning = HeldTerminalRecord.fromJson(JSON.parse(JSON.stringify(running.toJson())));

    Assert.areEqual(JSON.stringify(ended.toJson()), JSON.stringify(readEnded.toJson()));
    Assert.areEqual(0, readEnded.exit?.exitCode);
    Assert.isUndefined(readEnded.exit?.signal);
    Assert.isUndefined(readSignalled.exit?.exitCode);
    Assert.areEqual(9, readSignalled.exit?.signal);
    Assert.isNull(readRunning.exit);
    Assert.isTrue(readRunning.isEnding);
    Assert.isFalse(readEnded.isEnding);
    Assert.areEqual(started.getTime(), readRunning.started.getTime());
    Assert.areEqual("cmd.exe", readRunning.program);
    Assert.areEqual(40, readRunning.rows);
  }

  @TestMethod
  public refusesAnUnknownField(): void {
    const json = { ...new HeldTerminalRecord("shell-1", "/bin/bash", 42, new Date(0), 80, 24, null, false).toJson(), extra: 1 };

    Assert.throws(() => HeldTerminalRecord.fromJson(json), JsonException);
  }
}
