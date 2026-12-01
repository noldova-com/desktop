/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Socket } from "node:net";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IMainProcessCheck } from "../../../src/interfaces/i-main-process-check.js";
import type { IPeerUserApi } from "../../../src/interfaces/i-peer-user-api.js";
import { RuntimePeerCheck } from "../../../src/services/terminal-host/runtime-peer-check.js";

@TestClass
export class RuntimePeerCheckTests {
  private static readonly SOCKET: Socket = new Socket();

  @TestMethod
  public async admitsOnlyTheSameUsersRuntimeAndChecksTheUserFirst(): Promise<void> {
    const calls: string[] = [];
    const users = (isSame: boolean): IPeerUserApi => ({ isSameUserAsync: () => { calls.push("user"); return Promise.resolve(isSame); } });
    const program = (isRuntime: boolean): IMainProcessCheck => ({
      accept: () => calls.push("accept"),
      isMainProcessAsync: () => { calls.push("program"); return Promise.resolve(isRuntime); },
      isSameSender: () => true
    });

    new RuntimePeerCheck(users(true), program(true)).accept(RuntimePeerCheckTests.SOCKET);
    const admitted = await new RuntimePeerCheck(users(true), program(true)).isRuntimeAsync(RuntimePeerCheckTests.SOCKET);
    const otherProgram = await new RuntimePeerCheck(users(true), program(false)).isRuntimeAsync(RuntimePeerCheckTests.SOCKET);
    const otherUser = await new RuntimePeerCheck(users(false), program(true)).isRuntimeAsync(RuntimePeerCheckTests.SOCKET);

    Assert.isTrue(admitted);
    Assert.isFalse(otherProgram);
    Assert.isFalse(otherUser);
    Assert.areEqual("accept,user,program,user,program,user", calls.join(","));
  }

  @TestMethod
  public async acceptsWithACheckThatTakesNoSocketAtTheStart(): Promise<void> {
    const check = new RuntimePeerCheck({ isSameUserAsync: () => Promise.resolve(false) }, { isMainProcessAsync: () => Promise.resolve(true), isSameSender: () => true });

    check.accept(RuntimePeerCheckTests.SOCKET);

    Assert.isFalse(await check.isRuntimeAsync(RuntimePeerCheckTests.SOCKET));
  }

  @TestMethod
  @TestData("linux")
  @TestData("darwin")
  @TestData("win32")
  public createsTheChecksOfEachSystem(platform: string): void {
    Assert.isInstanceOf(RuntimePeerCheck.create(platform), RuntimePeerCheck);
    Assert.isInstanceOf(RuntimePeerCheck.create(platform, process.execPath, { APPIMAGE: "/home/person/Notes.AppImage" }), RuntimePeerCheck);
  }
}
