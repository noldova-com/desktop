/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Socket } from "node:net";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { PeerAccountException } from "@noldova/desktop.runtime";

import type { IPeerAccountCheck } from "../../../src/interfaces/i-peer-account-check.js";
import { PeerAccountCheck } from "../../../src/services/endpoint/peer-account-check.js";

@TestClass
export class PeerAccountCheckTests {
  @TestMethod
  public takesTheSameAccountAlone(): void {
    const socket = new Socket();
    const asked: Socket[] = [];
    const check = (isSame: boolean): PeerAccountCheck => new PeerAccountCheck({
      isSameUser: t => {
        asked.push(t);
        return isSame;
      }
    });

    PeerAccountCheck.require(check(true), socket);
    const exception = Assert.throws(() => PeerAccountCheck.require(check(false), socket), PeerAccountException);

    Assert.areEqual("The process at the other end of the connection runs as another account, so the connection was closed.", exception.message);
    Assert.areEqual(2, asked.filter(t => t === socket).length);
  }

  @TestMethod
  public refusesAnAccountThatCannotBeRead(): void {
    const cause = new Error("EINVAL");
    const check = new PeerAccountCheck({
      isSameUser: () => {
        throw cause;
      }
    });

    const exception = Assert.throws(() => PeerAccountCheck.require(check, new Socket()), PeerAccountException);

    Assert.areEqual("The account at the other end of the connection could not be read, so the connection was closed: Error: EINVAL", exception.message);
    Assert.areEqual(cause, exception.cause);
  }

  @TestMethod
  public checksOnMacOSAndLinuxOnly(): void {
    Assert.isTrue(PeerAccountCheck.create("win32").isSameAccount(new Socket()));

    for (const platform of ["darwin", "linux"])
      Assert.throws(() => PeerAccountCheck.require(PeerAccountCheck.create(platform), new Socket()), PeerAccountException);
  }

  @TestMethod
  public takesNoAnswerButTrue(): void {
    for (const answer of [undefined, null, 1, "true", Promise.resolve(true)]) {
      const check: IPeerAccountCheck = { isSameAccount: () => true };
      Reflect.set(check, "isSameAccount", () => answer);

      Assert.throws(() => PeerAccountCheck.require(check, new Socket()), PeerAccountException);
    }
  }
}
