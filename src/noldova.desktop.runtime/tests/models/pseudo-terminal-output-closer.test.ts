/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { type AddressInfo, type Socket, connect, createServer } from "node:net";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { PseudoTerminalOutputCloser } from "../../src/models/pseudo-terminal-output-closer.js";
import { MockedTimersFixture } from "../fixtures/mocked-timers.fixture.js";
import { ProcessSupervisorFixture } from "../fixtures/process-supervisor.fixture.js";
import { PseudoTerminalHandleFixture } from "../fixtures/pseudo-terminal-handle.fixture.js";

@TestClass
export class PseudoTerminalOutputCloserTests {
  private static readonly QUIET_MILLISECONDS: number = 100;

  private static close(handle: PseudoTerminalHandleFixture, reports: string[] = []): void {
    new PseudoTerminalOutputCloser(handle, PseudoTerminalOutputCloserTests.QUIET_MILLISECONDS, t => reports.push(t)).closeOnceQuiet();
  }

  @TestMethod
  public async closesTheOutputOnlyOnceItIsQuietAndNotPaused(): Promise<void> {
    const handle = new PseudoTerminalHandleFixture();
    const reports: string[] = [];
    let checks = 0;
    PseudoTerminalHandleFixture.addSocket(handle, {
      isPaused: () => {
        handle.calls.push("check");
        return ++checks < 3;
      },
      destroy: () => handle.calls.push("destroy")
    });
    const starting = performance.now();

    PseudoTerminalOutputCloserTests.close(handle, reports);
    handle.emit("the last output");
    await ProcessSupervisorFixture.waitForAsync(() => handle.calls.includes("destroy"));

    Assert.areEqual("check,check,check,destroy", handle.calls.join());
    Assert.isTrue(performance.now() - starting >= PseudoTerminalOutputCloserTests.QUIET_MILLISECONDS * 3 - 10);
    Assert.areEqual(0, reports.length);
  }

  @TestMethod
  public async closesTheOutputOnlyAfterTheLastOfLateBurstsAllDeliveredInOrder(): Promise<void> {
    using timers = new MockedTimersFixture();
    const handle = new PseudoTerminalHandleFixture();
    PseudoTerminalHandleFixture.addSocket(handle, { destroy: () => handle.calls.push("destroy") });
    handle.onData(t => handle.calls.push(t));

    PseudoTerminalOutputCloserTests.close(handle);
    for (const burst of ["first", "second", "third"]) {
      timers.tick(PseudoTerminalOutputCloserTests.QUIET_MILLISECONDS - 1);
      handle.emit(burst);
      handle.emit(`${burst} again`);
    }
    timers.tick(PseudoTerminalOutputCloserTests.QUIET_MILLISECONDS - 1);
    await setImmediate();
    Assert.areEqual("first,first again,second,second again,third,third again", handle.calls.join());
    timers.tick(1);
    await setImmediate();

    Assert.areEqual("first,first again,second,second again,third,third again,destroy", handle.calls.join());
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async startsTheQuietTimeAgainForOutputReadRightAfterItAndClosesNothingAfterAnExitThen(isOutput: boolean): Promise<void> {
    using timers = new MockedTimersFixture();
    const handle = new PseudoTerminalHandleFixture();
    PseudoTerminalHandleFixture.addSocket(handle, { destroy: () => handle.calls.push("destroy") });

    PseudoTerminalOutputCloserTests.close(handle);
    timers.tick(PseudoTerminalOutputCloserTests.QUIET_MILLISECONDS);
    if (isOutput)
      handle.emit("late");
    else
      handle.exit({ exitCode: 0 });
    await setImmediate();
    Assert.areEqual(0, handle.calls.length);
    timers.tick(PseudoTerminalOutputCloserTests.QUIET_MILLISECONDS);
    await setImmediate();

    Assert.areEqual(isOutput ? "destroy" : String.empty, handle.calls.join());
  }

  @TestMethod
  public async deliversOutputThatCameWhileTheThreadWasBusyPastTheQuietTime(): Promise<void> {
    const server = createServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const socket = connect((server.address() as AddressInfo).port, "127.0.0.1");
    const [[peer]] = await Promise.all([once(server, "connection") as Promise<[Socket]>, once(socket, "connect")]);
    const handle = new PseudoTerminalHandleFixture();
    PseudoTerminalHandleFixture.addSocket(handle, socket);
    socket.setEncoding("utf8").on("data", (t: string) => {
      handle.calls.push(t);
      handle.emit(t);
    });
    try {
      PseudoTerminalOutputCloserTests.close(handle);
      await setImmediate();
      peer.write("the last output");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, PseudoTerminalOutputCloserTests.QUIET_MILLISECONDS * 3);
      await once(socket, "close");
    }
    finally {
      socket.destroy();
      peer.destroy();
      server.close();
    }

    Assert.areEqual("the last output", handle.calls.join());
  }

  @TestMethod
  public async closesNothingOnceTheTerminalHasExited(): Promise<void> {
    const exited = new PseudoTerminalHandleFixture();
    const later = new PseudoTerminalHandleFixture(4_211);
    for (const handle of [exited, later])
      PseudoTerminalHandleFixture.addSocket(handle, { destroy: () => handle.calls.push("destroy") });

    PseudoTerminalOutputCloserTests.close(exited);
    exited.exit({ exitCode: 0 });
    exited.emit("output after the exit");
    PseudoTerminalOutputCloserTests.close(later);
    await ProcessSupervisorFixture.waitForAsync(() => later.calls.length > 0);

    Assert.areEqual(0, exited.calls.length);
  }

  @TestMethod
  @TestData("no output")
  @TestData("an output that isn't an object")
  @TestData("an output without a close")
  public async reportsAnOutputItCannotClose(what: string): Promise<void> {
    const handle = new PseudoTerminalHandleFixture();
    if (what !== "no output")
      PseudoTerminalHandleFixture.addSocket(handle, what === "an output without a close" ? {} : null);
    const reports: string[] = [];

    PseudoTerminalOutputCloserTests.close(handle, reports);
    await ProcessSupervisorFixture.waitForAsync(() => reports.length > 0);

    Assert.areEqual("The pseudo-terminal library has no _socket.destroy, so the runtime cannot stop or close its output. Its version may have changed how it keeps it.",
      reports.join("|"));
  }
}
