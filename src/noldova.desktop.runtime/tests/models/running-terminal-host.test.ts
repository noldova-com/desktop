/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, stat, symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { BuildIdentity } from "@noldova/desktop.protocol";

import { KeyFolderNotPrivateException } from "../../src/exceptions/key-folder-not-private.exception.js";
import { RunningTerminalHost } from "../../src/models/running-terminal-host.js";
import { RuntimeDiscovery } from "../../src/models/runtime-discovery.js";
import { DataDirectory } from "../../src/services/data-directory/data-directory.js";
import { OwnershipLock } from "../../src/services/ownership/ownership-lock.js";
import { SocketFolderFixture } from "../fixtures/socket-folder.fixture.js";

@TestClass
export class RunningTerminalHostTests {
  private static readonly BUILD: BuildIdentity = new BuildIdentity("1.0.0", 1, "a");

  @TestMethod
  public async listsEachThatRunsAndWhetherItIsOfThisBuild(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-rh-");
    const directory = new DataDirectory(folder.path);
    await mkdir(directory.discoveryFolder, { recursive: true });
    const places = ["0123456789abcdef", "1123456789abcdef", "2123456789abcdef", "3123456789abcdef"];
    for (const place of places)
      await mkdir(path.join(directory.terminalHostFolder, place), { recursive: true });
    const write = (file: string, version: string, program: string): Promise<void> => writeFile(file, JSON.stringify(
      new RuntimeDiscovery("127.0.0.1:52000", "capability-token", process.pid, program, version, 1, "a").toJson()));
    await write(directory.terminalHostFile, "0.9.0", "/opt/older");
    await write(path.join(directory.discoveryFolder, `${places[0]}.json`), "1.0.0", "/opt/own");
    await write(path.join(directory.discoveryFolder, `${places[2]}.json`), "1.0.0", "/opt/ended");
    using _own = OwnershipLock.acquire(new DataDirectory(path.join(directory.terminalHostFolder, places[0] ?? "")));
    using _unnamed = OwnershipLock.acquire(new DataDirectory(path.join(directory.terminalHostFolder, places[1] ?? "")));

    const hosts = await RunningTerminalHost.listAsync(directory, () => undefined, RunningTerminalHostTests.BUILD);

    const found = hosts.map(t => `${t.program} ${t.processId === process.pid} ${t.isOfThisBuild}`).sort();
    Assert.areEqual("/opt/older true false|/opt/own true true|null false false", found.join("|"));
  }

  @TestMethod
  public async makesNoFolderAndFailsWhenTheirsCannotBeKeptPrivate(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-rh-");
    const directory = new DataDirectory(folder.path);

    Assert.areEqual(0, (await RunningTerminalHost.listAsync(directory, () => undefined, RunningTerminalHostTests.BUILD)).length);
    Assert.isFalse(existsSync(directory.terminalHostFolder));
    if (process.platform === "win32")
      return;
    await mkdir(directory.terminalHostFolder, { recursive: true, mode: 0o755 });
    await RunningTerminalHost.listAsync(directory, () => undefined, RunningTerminalHostTests.BUILD);
    Assert.areEqual(0o700, (await stat(directory.terminalHostFolder)).mode & 0o777);
    const other = new DataDirectory(path.join(folder.path, "other"));
    await mkdir(other.root);
    await symlink(directory.terminalHostFolder, other.terminalHostFolder);
    const linked = new DataDirectory(path.join(folder.path, "linked"));
    await mkdir(linked.root);
    await symlink(directory.terminalHostFolder, linked.discoveryFolder);

    for (const refused of [other, linked])
      await Assert.throwsAsync(() => RunningTerminalHost.listAsync(refused, () => undefined, RunningTerminalHostTests.BUILD), KeyFolderNotPrivateException);
  }
}
