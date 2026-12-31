/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { chmod } from "node:fs/promises";
import path from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Handshake } from "@noldova/desktop.protocol";
import { Endpoint, PeerAccountException, RuntimeClient } from "@noldova/desktop.runtime";

import { ClientListenerFixture } from "../../fixtures/client-listener.fixture.js";
import { OtherUserFixture } from "../../fixtures/other-user.fixture.js";
import { RuntimeClientFixture } from "../../fixtures/runtime-client.fixture.js";
import { RuntimeServerFixture } from "../../fixtures/runtime-server.fixture.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";

@TestClass
export class PeerAccountOtherUserTests {
  private static readonly REACHABLE_FOLDER: number = 0o711;
  private static readonly SHARED_FOLDER: number = 0o777;
  private static readonly REACHABLE_SOCKET: number = 0o666;

  @TestMethod
  @OtherUserFixture.available()
  public async answersTheSameAccountAndNothingToAnotherEvenWithTheToken(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-other-");
    await using fixture = new RuntimeServerFixture();
    const socketPath = path.join(folder.path, "runtime.sock");
    fixture.endpoint = await fixture.server.listenSocketAsync(socketPath);
    await chmod(folder.path, PeerAccountOtherUserTests.REACHABLE_FOLDER);
    await chmod(socketPath, PeerAccountOtherUserTests.REACHABLE_SOCKET);

    const { response: own } = await fixture.handshakeAsync();
    const other = await OtherUserFixture.exchangeAsync(socketPath, `${new Handshake("tester:0", RuntimeServerFixture.IDENTITY, RuntimeServerFixture.TOKEN, "tester").toText()}\n`);

    Assert.isFalse(own.hasFailed, own.toText());
    Assert.areEqual(String.empty, other);
    Assert.areEqual(1, fixture.server.sessionCount);
    Assert.areEqual("Connection 2 was refused: PeerAccountException: The process at the other end of the connection runs as another account, so the connection was closed.\n",
      fixture.diagnostics.text);
  }

  @TestMethod
  @OtherUserFixture.available()
  public async sendsNothingToAnotherAccountsServer(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-other-");
    await chmod(folder.path, PeerAccountOtherUserTests.SHARED_FOLDER);
    const socketPath = path.join(folder.path, "runtime.sock");
    const server = await OtherUserFixture.serveAsync(socketPath);

    const exception = await Assert.throwsAsync(() => RuntimeClient.connectAsync(Endpoint.socket(socketPath), RuntimeServerFixture.TOKEN, RuntimeServerFixture.IDENTITY, "tester",
      new ClientListenerFixture(), RuntimeClientFixture.SETTINGS), PeerAccountException);

    Assert.areEqual("The process at the other end of the connection runs as another account, so the connection was closed.", exception.message);
    Assert.areEqual(0, await server.received);
  }
}
