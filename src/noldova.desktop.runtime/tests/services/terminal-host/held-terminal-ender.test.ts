/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { PseudoTerminalStopOutcome } from "../../../src/enums/pseudo-terminal-stop-outcome.js";
import { HeldTerminalName } from "../../../src/models/held-terminal-name.js";
import { HeldTerminal } from "../../../src/services/terminal-host/held-terminal.js";
import { HeldTerminalEnderFixture } from "../../fixtures/held-terminal-ender.fixture.js";
import { PseudoTerminalHandleFixture } from "../../fixtures/pseudo-terminal-handle.fixture.js";
import { RecordingProcessEnderFixture } from "../../fixtures/recording-process-ender.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class HeldTerminalEnderTests {
  @TestMethod
  @TestData("linux", "pause,resume")
  @TestData("win32", "pause,resume,kill")
  public async endsARunningTerminalThroughTheProcessEnderClosingItsConsoleOnWindows(platform: string, calls: string): Promise<void> {
    const ender = new RecordingProcessEnderFixture();
    ender.release();
    const diagnostics = new TextOutputFixture();
    const terminals = HeldTerminalEnderFixture.create(ender, platform, diagnostics);
    const handle = new PseudoTerminalHandleFixture();
    const terminal = HeldTerminalEnderTests.hold(handle);
    terminal.pause();
    ender.forced.push(4_211);

    terminals.follow(terminal, terminals.now());
    const unended = await terminals.endAsync([terminal]);

    Assert.areEqual(0, unended.length);
    Assert.areEqual("adopt 4210 false,claim notes 4210,stop 4210 SIGHUP|", ender.calls.join());
    Assert.areEqual(calls, handle.calls.join());
    Assert.areEqual(PseudoTerminalStopOutcome.Forced, terminal.stopOutcome);
    Assert.isTrue(diagnostics.text.includes("4211"), diagnostics.text);
  }

  @TestMethod
  public async closesTheOutputOfATerminalItsEnderReleasesAndWritesWhenItCannot(): Promise<void> {
    const ender = new RecordingProcessEnderFixture();
    ender.releasesOutput = true;
    const diagnostics = new TextOutputFixture();
    const terminals = HeldTerminalEnderFixture.create(ender, "win32", diagnostics);
    const held = new PseudoTerminalHandleFixture();
    PseudoTerminalHandleFixture.addSocket(held, {
      destroy: () => {
        held.calls.push("destroy");
        held.exit({ exitCode: 1 });
      }
    });
    const closeless = new PseudoTerminalHandleFixture(4_220);
    const both = [held, closeless].map(t => HeldTerminalEnderTests.hold(t));
    both.forEach(t => terminals.follow(t, terminals.now()));

    await terminals.endAsync(both);

    Assert.areEqual("kill,destroy", held.calls.join());
    Assert.isTrue(diagnostics.text.includes("_socket.destroy"), diagnostics.text);
  }

  @TestMethod
  public async endsWhatATerminalThatExitedByItselfLeftOnlyWithTheTerminal(): Promise<void> {
    const ender = new RecordingProcessEnderFixture();
    ender.keepsLeft = true;
    const terminals = HeldTerminalEnderFixture.create(ender);
    const handle = new PseudoTerminalHandleFixture();
    const terminal = HeldTerminalEnderTests.hold(handle);

    terminals.follow(terminal, terminals.now());
    handle.exit({ exitCode: 0 });
    await terminals.endAsync([terminal]);
    await terminals.endAsync([terminal]);

    Assert.areEqual("adopt 4210 false,claim notes 4210,exited 4210 true,stop |4210", ender.calls.join());
    Assert.areEqual(PseudoTerminalStopOutcome.Ended, terminal.stopOutcome);
    Assert.areEqual(String.empty, handle.calls.join());
  }

  @TestMethod
  public async writesWhatItForcedAfterAnExitWithAnErrorAndWhyItCouldNotLook(): Promise<void> {
    const ender = new RecordingProcessEnderFixture();
    const diagnostics = new TextOutputFixture();
    const terminals = HeldTerminalEnderFixture.create(ender, "linux", diagnostics);
    const forced = new PseudoTerminalHandleFixture();
    const unread = new PseudoTerminalHandleFixture(4_220);
    const first = HeldTerminalEnderTests.hold(forced);
    const second = HeldTerminalEnderTests.hold(unread);
    ender.forced.push(4_211);

    terminals.follow(first, terminals.now());
    forced.exit({ exitCode: 1 });
    await terminals.endAsync([first]);
    ender.exitFailure = new Error("The process list can't be read.");
    terminals.follow(second, terminals.now());
    unread.exit({ exitCode: 1 });
    await terminals.endAsync([second]);

    Assert.areEqual("Forced MayStillRun", `${first.stopOutcome} ${second.stopOutcome}`);
    Assert.areEqual("exited 4210 false,exited 4220 false", ender.calls.filter(t => t.startsWith("exited") || t.startsWith("stop")).join());
    Assert.isTrue(diagnostics.text.includes("4211"), diagnostics.text);
    Assert.isTrue(diagnostics.text.includes("The process list can't be read."), diagnostics.text);
  }

  @TestMethod
  public async killsATerminalWithoutAProcessItselfAndWritesWhyItCouldNot(): Promise<void> {
    const ender = new RecordingProcessEnderFixture();
    const diagnostics = new TextOutputFixture();
    const terminals = HeldTerminalEnderFixture.create(ender, "win32", diagnostics);
    const handle = new PseudoTerminalHandleFixture(0);
    const broken = new PseudoTerminalHandleFixture(0);
    broken.killFailure = new Error("The pseudo console is gone.");
    const held = [HeldTerminalEnderTests.hold(handle), HeldTerminalEnderTests.hold(broken)];

    for (const terminal of held)
      terminals.follow(terminal, terminals.now());
    const unended = await terminals.endAsync(held);

    Assert.areEqual(String.empty, ender.calls.join());
    Assert.areEqual("kill", handle.calls.join());
    Assert.isTrue(unended.length === 1 && unended[0] === held[1]);
    Assert.isTrue(diagnostics.text.includes("The pseudo console is gone."), diagnostics.text);
  }

  @TestMethod
  public async followsNoTerminalThatHasExitedAlready(): Promise<void> {
    const ender = new RecordingProcessEnderFixture();
    const terminals = HeldTerminalEnderFixture.create(ender);
    const handle = new PseudoTerminalHandleFixture();
    const terminal = HeldTerminalEnderTests.hold(handle);

    handle.exit({ exitCode: 0 });
    terminals.follow(terminal, terminals.now());
    await terminals.endAsync([terminal]);

    Assert.areEqual(String.empty, [...ender.calls, ...handle.calls].join());
  }

  @TestMethod
  public async writesWhatFailsWhileItFollowsAndEndsATerminalAndGivesBackWhatStillRuns(): Promise<void> {
    const ender = new RecordingProcessEnderFixture(1);
    const diagnostics = new TextOutputFixture();
    const terminals = HeldTerminalEnderFixture.create(ender, "win32", diagnostics);
    const unclosed = new PseudoTerminalHandleFixture();
    unclosed.killFailure = new Error("The pseudo console didn't close.");
    const first = HeldTerminalEnderTests.hold(unclosed);
    const second = HeldTerminalEnderTests.hold(new PseudoTerminalHandleFixture(4_220));
    ender.claimFailure = new Error("The program has no job.");

    terminals.follow(first, terminals.now());
    terminals.follow(second, terminals.now());
    const unendedFirst = await terminals.endAsync([first]);
    ender.stopFailure = new Error("The end failed.");
    const unendedSecond = await terminals.endAsync([second]);
    ender.stopFailure = null;
    ender.release();
    const unendedLast = await terminals.endAsync([first, second]);

    Assert.areEqual("1 1 0", [unendedFirst, unendedSecond, unendedLast].map(t => t.length).join(" "));
    for (const text of ["The program has no job.", "The pseudo console didn't close.", "The end failed."])
      Assert.isTrue(diagnostics.text.includes(text), diagnostics.text);
  }

  private static hold(handle: PseudoTerminalHandleFixture): HeldTerminal {
    return new HeldTerminal(new HeldTerminalName("notes", "shell-1"), "/bin/sh", handle, 80, 24, "/copies/notes", "linux", 1, new Date(), () => true);
  }
}
