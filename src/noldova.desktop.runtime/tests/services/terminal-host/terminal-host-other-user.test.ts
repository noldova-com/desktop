/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { chmod } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FailureCode, Handshake, Response, WireDecoder } from "@noldova/desktop.protocol";
import { Endpoint as PublicEndpoint } from "@noldova/desktop.runtime";

import { CapabilityToken } from "../../../src/models/capability-token.js";
import type { IMainProcessCheck } from "../../../src/interfaces/i-main-process-check.js";
import { MethodRegistry } from "../../../src/services/registry/method-registry.js";
import { PosixPeerProcessApi } from "../../../src/services/process/posix-peer-process-api.js";
import { RuntimeBuild } from "../../../src/models/runtime-build.js";
import { RuntimePeerCheck } from "../../../src/services/terminal-host/runtime-peer-check.js";
import { ServerSettings } from "../../../src/models/server-settings.js";
import { TerminalHostServer } from "../../../src/services/terminal-host/terminal-host-server.js";
import { UnexpectedMessageException } from "../../exceptions/unexpected-message.exception.js";
import { OtherUserFixture } from "../../fixtures/other-user.fixture.js";
import { MainProcessCheckFixture } from "../../fixtures/peer-check-doubles.fixture.js";
import { RawConnectionFixture } from "../../fixtures/raw-connection.fixture.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class TerminalHostOtherUserTests {
  private static readonly REACHABLE_FOLDER: number = 0o711;
  private static readonly REACHABLE_SOCKET: number = 0o666;

  @TestMethod
  @OtherUserFixture.available()
  public async admitsTheSameAccountAndRefusesAnotherEvenWithTheToken(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-other-");
    const token = new CapabilityToken("host-token");
    const diagnostics = new TextOutputFixture();
    const program: IMainProcessCheck = new MainProcessCheckFixture(true);
    const server = new TerminalHostServer(RuntimeBuild.identity, token, new MethodRegistry(), new ServerSettings(),
      new RuntimePeerCheck(PosixPeerProcessApi.create(), program), () => undefined, diagnostics);
    const socketPath = path.join(folder.path, "terminal-host.sock");
    const endpoint = await server.listenSocketAsync(socketPath);
    try {
      await chmod(folder.path, TerminalHostOtherUserTests.REACHABLE_FOLDER);
      await chmod(socketPath, TerminalHostOtherUserTests.REACHABLE_SOCKET);
      using own = await RawConnectionFixture.connectAsync(PublicEndpoint.parse(endpoint.toString()));
      own.sendMessages(new Handshake("runtime:0", RuntimeBuild.identity, token.value, "runtime"));
      const admitted = await own.readResponseAsync();

      const text = await OtherUserFixture.exchangeAsync(socketPath, `${new Handshake("runtime:1", RuntimeBuild.identity, token.value, "runtime").toText()}\n`);
      const refused = TerminalHostOtherUserTests.readResponse(text);

      Assert.isFalse(admitted.hasFailed, `the same account is admitted: ${admitted.toText()}`);
      Assert.areEqual(`${FailureCode.Unauthorized}|Only the runtime of the same person and app may connect to the terminal host.`,
        `${refused.failure?.code}|${refused.failure?.message}`);
      Assert.areEqual("Connection 2 to the terminal host is not from the same person's runtime of this app, so it was refused.\n", diagnostics.text);
      Assert.areEqual(1, server.clientCount);
    }
    finally {
      await server.closeAsync();
    }
  }

  private static readResponse(text: string): Response {
    const message = new WireDecoder().decode(text.split("\n")[0] ?? String.empty);
    if (!(message instanceof Response))
      throw new UnexpectedMessageException("a response", message.toText());
    return message;
  }
}
