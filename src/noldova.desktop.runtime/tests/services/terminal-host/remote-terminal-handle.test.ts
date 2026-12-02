/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import type { IPseudoTerminalExit } from "../../../src/interfaces/i-pseudo-terminal-exit.js";
import { HeldTerminalName } from "../../../src/models/held-terminal-name.js";
import { HeldTerminalOutput } from "../../../src/models/held-terminal-output.js";
import { RemoteTerminalHandle } from "../../../src/services/terminal-host/remote-terminal-handle.js";

@TestClass
export class RemoteTerminalHandleTests {
  private static readonly NAME: HeldTerminalName = new HeldTerminalName("notes", "shell-1");

  @TestMethod
  public async keepsOutputUntilItOpensAndDropsWhatTheReplayAlreadyHeld(): Promise<void> {
    const handle = new RemoteTerminalHandle(RemoteTerminalHandleTests.NAME, () => undefined);
    const data: string[] = [];

    handle.receive(RemoteTerminalHandleTests.output("replayed", 3));
    handle.receive(RemoteTerminalHandleTests.output("new", 4));
    handle.open(9, 3);
    handle.receive(RemoteTerminalHandleTests.output("later", 5));
    handle.onData(t => data.push(t));
    handle.receive(RemoteTerminalHandleTests.output("heard", 6));

    Assert.areEqual(9, handle.pid);
    Assert.areEqual("new|later|heard", data.join("|"));
  }

  @TestMethod
  public async reportsAnExitOnlyOnceItOpensAndToAListenerAddedAfterIt(): Promise<void> {
    const handle = new RemoteTerminalHandle(RemoteTerminalHandleTests.NAME, () => undefined);
    const early: IPseudoTerminalExit[] = [];
    const late: IPseudoTerminalExit[] = [];

    handle.onExit(t => early.push(t));
    handle.end({ exitCode: 2 });
    const beforeOpen = early.length;
    handle.open(9, 0);
    handle.onExit(t => late.push(t));
    handle.end({ exitCode: 3 });

    Assert.areEqual(0, beforeOpen);
    Assert.areEqual("2", early.map(t => t.exitCode).join(","));
    Assert.areEqual("2", late.map(t => t.exitCode).join(","));
    Assert.isFalse(handle.isOpen);
  }

  @TestMethod
  public async sendsItsCallsWhileOpenAndNoneOnceDetached(): Promise<void> {
    const sent: string[] = [];
    const handle = new RemoteTerminalHandle(RemoteTerminalHandleTests.NAME, (t, u: JsonValue) => sent.push(`${t.text} ${JSON.stringify(u)}`));
    const data: string[] = [];
    handle.onData(t => data.push(t));
    handle.open(9, 0);

    handle.write("ls");
    handle.resize(100, 30);
    handle.pause();
    handle.resume();
    handle.kill();
    handle.kill("SIGINT");
    handle.detach();
    await handle.detached;
    handle.write("after");
    handle.detach();
    handle.end({ exitCode: 0 });
    handle.receive(RemoteTerminalHandleTests.output("after", 1));

    Assert.areEqual(6, sent.length);
    Assert.areEqual("terminals.write|terminals.resize|terminals.pause|terminals.resume|terminals.kill|terminals.kill", sent.map(t => t.split(" ")[0]).join("|"));
    Assert.isTrue((sent[0] ?? String.empty).includes("\"ls\""));
    Assert.isTrue((sent[1] ?? String.empty).includes("100"));
    Assert.isTrue((sent[5] ?? String.empty).includes("SIGINT"));
    Assert.areEqual(0, data.length);
    Assert.isFalse(handle.isOpen);
  }

  @TestMethod
  public async stopsHearingAListenerItsSubscriptionDisposed(): Promise<void> {
    const handle = new RemoteTerminalHandle(RemoteTerminalHandleTests.NAME, () => undefined);
    const data: string[] = [];
    const exits: IPseudoTerminalExit[] = [];
    handle.open(9, 0);

    const output = handle.onData(t => data.push(t));
    const exit = handle.onExit(t => exits.push(t));
    output.dispose();
    exit.dispose();
    handle.receive(RemoteTerminalHandleTests.output("unheard", 1));
    handle.end({ exitCode: 0 });

    Assert.areEqual(0, data.length);
    Assert.areEqual(0, exits.length);
  }

  private static output(data: string, sequence: number): HeldTerminalOutput {
    return new HeldTerminalOutput(RemoteTerminalHandleTests.NAME, data, sequence);
  }
}
