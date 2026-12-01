/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import { PassThrough } from "node:stream";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { MethodFailureException } from "../../../src/exceptions/method-failure.exception.js";
import { PseudoTerminalKeyTakenException } from "../../../src/exceptions/pseudo-terminal-key-taken.exception.js";
import { PseudoTerminalNotFoundException } from "../../../src/exceptions/pseudo-terminal-not-found.exception.js";
import type { IPseudoTerminalExit } from "../../../src/interfaces/i-pseudo-terminal-exit.js";
import { HeldTerminalName } from "../../../src/models/held-terminal-name.js";
import { HeldTerminalStart } from "../../../src/models/held-terminal-start.js";
import { HeldTerminalLink } from "../../../src/services/terminal-host/held-terminal-link.js";
import type { RemoteTerminalHandle } from "../../../src/services/terminal-host/remote-terminal-handle.js";
import { HeldTerminalLinkFixture } from "../../fixtures/held-terminal-link.fixture.js";

@TestClass
export class HeldTerminalLinkTests {
  @TestMethod
  public async attachesAgainAfterTheRuntimeLetGoWithTheKeptOutputAndNothingRepeated(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const first = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");

    const started = await first.startAsync(fixture.createStart(name));
    const firstOutput = HeldTerminalLinkTests.collect(started);
    started.write("before");
    await firstOutput.waitForAsync("before");
    await first.closeAsync();
    await started.detached;
    const second = new HeldTerminalLink(fixture.connector, new PassThrough());
    const { handle, attachment } = await second.attachAsync(name);
    const secondOutput = HeldTerminalLinkTests.collect(handle);
    handle.write("after");
    await secondOutput.waitForAsync("after");
    const records = await second.listAsync("notes");
    await second.forgetAsync(name);
    const exit = await HeldTerminalLinkTests.waitForExitAsync(handle);
    await second.closeAsync();

    Assert.areEqual(7, started.pid);
    Assert.areEqual("before", firstOutput.text);
    Assert.areEqual("before", attachment.replay.text);
    Assert.isFalse(attachment.replay.isTruncated);
    Assert.areEqual(7, handle.pid);
    Assert.areEqual("after", secondOutput.text);
    Assert.areEqual(1, records.length);
    Assert.areEqual("shell-1", records[0]?.key);
    Assert.areEqual(0, exit.exitCode);
  }

  @TestMethod
  public async detachesTheEarlierHandleWhenAnotherAttachTakesTheTerminalOver(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const link = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");

    const started = await link.startAsync(fixture.createStart(name));
    const { handle } = await link.attachAsync(name);
    await started.detached;
    const isStartedOpen = started.isOpen;
    await link.forgetAsync(name);
    await HeldTerminalLinkTests.waitForExitAsync(handle);
    await link.closeAsync();

    Assert.isFalse(isStartedOpen);
    Assert.isFalse(handle.isOpen);
  }

  @TestMethod
  public async refusesATakenKeyAndNamesAKeyItDoesNotHold(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const link = new HeldTerminalLink(fixture.connector, new PassThrough());
    const other = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");
    const absent = new HeldTerminalName("notes", "shell-2");

    await link.startAsync(fixture.createStart(name));
    const takenHere = await Assert.throwsAsync(() => link.startAsync(fixture.createStart(name)), PseudoTerminalKeyTakenException);
    const takenThere = await Assert.throwsAsync(() => other.startAsync(fixture.createStart(name)), PseudoTerminalKeyTakenException);
    const unattached = await Assert.throwsAsync(() => link.attachAsync(absent), PseudoTerminalNotFoundException);
    const unforgotten = await Assert.throwsAsync(() => link.forgetAsync(absent), PseudoTerminalNotFoundException);
    const listed = await other.listAsync("notes");
    await link.forgetAsync(name);
    await link.closeAsync();
    await other.closeAsync();

    Assert.areEqual("shell-1", takenHere.key);
    Assert.areEqual("shell-1", takenThere.key);
    Assert.areEqual("shell-2", unattached.key);
    Assert.areEqual("shell-2", unforgotten.key);
    Assert.areEqual(1, listed.length);
  }

  @TestMethod
  public async reportsAFailedStartAndFreesItsKey(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const link = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");
    const missing = pathToFileURL(path.join(fixture.folder, "missing", "index.js")).href;

    await Assert.throwsAsync(() => link.startAsync(new HeldTerminalStart(name, missing, "/bin/sh", [], null, 80, 24, fixture.folder, {}, false)), MethodFailureException);
    const started = await link.startAsync(fixture.createStart(name));
    await link.forgetAsync(name);
    await HeldTerminalLinkTests.waitForExitAsync(started);
    await link.closeAsync();

    Assert.areEqual(7, started.pid);
  }

  @TestMethod
  public async endsItsHandlesWhenTheTerminalHostIsLost(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const link = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");

    const started = await link.startAsync(fixture.createStart(name));
    const exiting = HeldTerminalLinkTests.waitForExitAsync(started);
    fixture.host.requestStop();
    const exit = await exiting;
    const isOpen = started.isOpen;
    started.write("lost");
    await link.closeAsync();

    Assert.isUndefined(exit.exitCode);
    Assert.isFalse(isOpen);
  }

  @TestMethod
  public async endsEveryTerminalItHoldsAndStopsTheTerminalHost(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const link = new HeldTerminalLink(fixture.connector, new PassThrough());

    const notes = await link.startAsync(fixture.createStart(new HeldTerminalName("notes", "shell-1")));
    const tasks = await link.startAsync(fixture.createStart(new HeldTerminalName("tasks", "shell-1")));
    const modules = await link.listModulesAsync();
    const exits = Promise.all([HeldTerminalLinkTests.waitForExitAsync(notes), HeldTerminalLinkTests.waitForExitAsync(tasks)]);
    await link.endAllAsync();
    await fixture.host.waitForStopAsync();
    await exits;
    const left = await link.listModulesAsync();
    await link.closeAsync();

    Assert.areEqual("notes,tasks", [...modules].sort().join(","));
    Assert.areEqual(0, left.length);
  }

  @TestMethod
  public async startsNoTerminalHostToListAttachForgetOrEndAndAnswersThatItHoldsNone(): Promise<void> {
    let starts = 0;
    let finds = 0;
    const link = new HeldTerminalLink({
      connectAsync: () => {
        starts++;
        return Promise.reject(new Error("The terminal host was started."));
      },
      findAsync: () => {
        finds++;
        return finds === 1 ? Promise.reject(new Error("The terminal host could not be read.")) : Promise.resolve(null);
      }
    }, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");

    await Assert.throwsAsync(() => link.listAsync("notes"), Error);
    const listed = await link.listAsync("notes");
    const modules = await link.listModulesAsync();
    const unattached = await Assert.throwsAsync(() => link.attachAsync(name), PseudoTerminalNotFoundException);
    const unforgotten = await Assert.throwsAsync(() => link.forgetAsync(name), PseudoTerminalNotFoundException);
    await link.endAllAsync();
    const startsBefore = starts;
    await Assert.throwsAsync(() => link.startAsync(new HeldTerminalStart(name, "file:///pty/index.js", "/bin/sh", [], null, 80, 24, "/", {}, false)), Error);
    await link.closeAsync();

    Assert.areEqual(0, listed.length);
    Assert.areEqual(0, modules.length);
    Assert.areEqual("shell-1", unattached.key);
    Assert.areEqual("shell-1", unforgotten.key);
    Assert.areEqual(0, startsBefore);
    Assert.areEqual(1, starts);
  }

  private static collect(handle: RemoteTerminalHandle): { readonly text: string; waitForAsync(text: string): Promise<void> } {
    let text = String.empty;
    const waiters: [string, () => void][] = [];
    handle.onData(data => {
      text += data;
      for (const waiter of waiters.filter(t => text.includes(t[0]))) {
        waiters.splice(waiters.indexOf(waiter), 1);
        waiter[1]();
      }
    });
    return {
      get text(): string {
        return text;
      },
      waitForAsync: (expected: string) => text.includes(expected) ? Promise.resolve() : new Promise<void>(resolve => waiters.push([expected, resolve]))
    };
  }

  private static waitForExitAsync(handle: RemoteTerminalHandle): Promise<IPseudoTerminalExit> {
    return new Promise<IPseudoTerminalExit>(resolve => handle.onExit(resolve));
  }

}
