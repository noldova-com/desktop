/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, utimes, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { ProcessIdentity } from "@noldova/context.processes";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { BuildIdentity } from "@noldova/desktop.protocol";

import { RuntimeDiscovery } from "../../../src/models/runtime-discovery.js";
import type { TerminalHostOptions } from "../../../src/models/terminal-host-options.js";
import { DataDirectory } from "../../../src/services/data-directory/data-directory.js";
import { OwnershipLock } from "../../../src/services/ownership/ownership-lock.js";
import { ReusedProcessNumber } from "../../../src/services/terminal-host/reused-process-number.js";
import { TerminalHostPlaces } from "../../../src/services/terminal-host/terminal-host-places.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";

@TestClass
export class TerminalHostPlacesTests {
  private static readonly BUILD: BuildIdentity = new BuildIdentity("1.0.0", 1, "a");

  @TestMethod
  public async namesWhatRunsInAPlace(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hp-");
    const places = await TerminalHostPlacesTests.createAsync(folder.path);
    const ended = spawn(process.execPath, ["-e", "0"], { stdio: "ignore" });
    await once(ended, "exit");
    const readAsync = async (options: TerminalHostOptions, record: BuildIdentity | string | null, processId: number, isLocked: boolean): Promise<string> => {
      if (!Object.isNull(record))
        await writeFile(options.discoveryFile, Object.isString(record) ? record : TerminalHostPlacesTests.format(record, processId));
      using _lock = isLocked ? OwnershipLock.acquire(options.lockDirectory) : null;
      const place = await places.readAsync(options);
      return `${place.state} ${place.record?.processId === processId}`;
    };
    const others = [new BuildIdentity("1.0.1", 1, "a"), new BuildIdentity("1.0.0", 2, "a"), new BuildIdentity("1.0.0", 1, "b")];

    for (const options of [places.first, places.own]) {
      const isFirst = options === places.first;
      Assert.areEqual("Free false", await readAsync(options, null, 0, false));
      Assert.areEqual("Unknown false", await readAsync(options, null, 0, true));
      Assert.areEqual("Own true", await readAsync(options, TerminalHostPlacesTests.BUILD, process.pid, true));
      Assert.areEqual("Free false", await readAsync(options, TerminalHostPlacesTests.BUILD, process.pid, false));
      Assert.areEqual("Unknown false", await readAsync(options, TerminalHostPlacesTests.BUILD, ended.pid ?? 0, true));
      for (const other of others) {
        Assert.areEqual("Other true", await readAsync(options, other, process.pid, true));
        Assert.areEqual(isFirst ? "Other true" : "Free false", await readAsync(options, other, process.pid, false));
        Assert.areEqual("Free false", await readAsync(options, other, ended.pid ?? 0, false));
      }
      Assert.areEqual("Unknown false", await readAsync(options, "{\"formatVersion\":", 0, true));
      Assert.areEqual("Free false", await readAsync(options, "{\"formatVersion\":", 0, false));
    }
  }

  @TestMethod
  public async takesAnotherProgramWithAnEndedHostsNumberForNoHost(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hp-");
    const places = await TerminalHostPlacesTests.createAsync(folder.path);
    const file = places.first.discoveryFile;
    const older = new BuildIdentity("0.9.0", 1, "z");
    const other = path.join(folder.path, "other");
    const readAsync = async (program: string, written: Date): Promise<string> => {
      await writeFile(file, TerminalHostPlacesTests.format(older, process.pid, program));
      await utimes(file, written, written);
      return (await places.readAsync(places.first)).state;
    };
    const now = new Date();
    const before = new Date(0);

    Assert.areEqual("Free", await readAsync(other, before));
    Assert.areEqual(0, (await places.listHeldAsync()).length);
    Assert.areEqual("Other", await readAsync(process.execPath, before));
    Assert.areEqual(1, (await places.listHeldAsync()).length);
    Assert.areEqual("Other", await readAsync(other, now));
    await readAsync(other, before);
    using _lock = OwnershipLock.acquire(places.first.lockDirectory);
    Assert.areEqual("Other", (await places.readAsync(places.first)).state);
  }

  @TestMethod
  public async keepsAHostInTheListWhileTheProgramOfALaterProcessCannotBeRead(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hp-");
    const { first } = await TerminalHostPlacesTests.createAsync(folder.path);
    await writeFile(first.discoveryFile, TerminalHostPlacesTests.format(new BuildIdentity("0.9.0", 1, "z"), process.pid, path.join(folder.path, "other")));
    await utimes(first.discoveryFile, new Date(0), new Date(0));

    for (const readImageAsync of [() => Promise.resolve(null), () => Promise.reject(new Error("read"))]) {
      const reused = new ReusedProcessNumber({ isSame: () => false, readImageAsync }, ProcessIdentity);
      const places = new TerminalHostPlaces(first.dataDirectory, process.execPath, process.platform, TerminalHostPlacesTests.BUILD, 1_000, () => undefined, reused);
      Assert.areEqual("Other", (await places.listHeldAsync()).map(t => t.state).join(" "));
    }
  }

  @TestMethod
  public async givesEachBuildOfEachCopyAPlaceOfItsOwn(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hp-");
    const files = new Set<string>();
    for (const program of [process.execPath, path.join(folder.path, "other")])
      for (const build of [TerminalHostPlacesTests.BUILD, new BuildIdentity("1.0.1", 1, "a"), new BuildIdentity("1.0.0", 2, "a"), new BuildIdentity("1.0.0", 1, "b")]) {
        const places = await TerminalHostPlacesTests.createAsync(folder.path, build, program);
        files.add(places.own.discoveryFile);
        files.add(places.moved.discoveryFile);
      }

    Assert.areEqual(10, files.size);
  }

  @TestMethod
  public async listsEveryPlaceWhereSomethingRunsAndWhoseItIs(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hp-");
    const places = await TerminalHostPlacesTests.createAsync(folder.path);
    const later = await TerminalHostPlacesTests.createAsync(folder.path, new BuildIdentity("1.0.1", 1, "b"));
    const copy = await TerminalHostPlacesTests.createAsync(folder.path, new BuildIdentity("1.0.2", 1, "c"), path.join(folder.path, "other"));
    const none = await places.listHeldAsync();
    using _first = OwnershipLock.acquire(places.first.lockDirectory);
    using _later = OwnershipLock.acquire(later.own.lockDirectory);
    using _copy = OwnershipLock.acquire(copy.own.lockDirectory);
    OwnershipLock.acquire(places.moved.lockDirectory).release();
    await mkdir(path.join(places.first.lockDirectory.root, "copies"));
    await writeFile(later.own.discoveryFile, TerminalHostPlacesTests.format(new BuildIdentity("1.0.1", 1, "b"), process.pid));
    await writeFile(copy.own.discoveryFile, TerminalHostPlacesTests.format(new BuildIdentity("1.0.2", 1, "c"), process.pid, path.join(folder.path, "other")));

    const held = await places.listHeldAsync();

    Assert.areEqual(0, none.length);
    Assert.areEqual([places.first.discoveryFile, later.own.discoveryFile, copy.own.discoveryFile].sort().join(), held.map(t => t.options.discoveryFile).sort().join());
    Assert.areEqual(copy.own.discoveryFile, held.filter(t => !places.isOfInstallation(t)).map(t => t.options.discoveryFile).join());
  }

  @TestMethod
  public async waitsForARecordOrTheEndWhileSomethingWithoutANameHoldsAPlace(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hp-");
    const places = await TerminalHostPlacesTests.createAsync(folder.path);
    const lock = OwnershipLock.acquire(places.own.lockDirectory);
    const givenUp = await places.settleAsync(places.own, 0);
    const starting = places.settleAsync(places.own, 10_000);
    await writeFile(places.own.discoveryFile, TerminalHostPlacesTests.format(TerminalHostPlacesTests.BUILD, process.pid));
    const started = await starting;
    await writeFile(places.own.discoveryFile, "");
    const ending = places.settleAsync(places.own, 10_000);
    lock.release();

    Assert.areEqual("Unknown Own Free", [givenUp, started, await ending].map(t => t.state).join(" "));
  }

  private static async createAsync(folder: string, build: BuildIdentity = TerminalHostPlacesTests.BUILD, program: string = process.execPath): Promise<TerminalHostPlaces> {
    const dataDirectory = new DataDirectory(path.join(folder, "data"));
    await mkdir(dataDirectory.discoveryFolder, { recursive: true });
    return new TerminalHostPlaces(dataDirectory, program, process.platform, build, 1_000, () => undefined);
  }

  private static format(build: BuildIdentity, processId: number, program: string = process.execPath): string {
    return JSON.stringify(new RuntimeDiscovery("tcp://127.0.0.1:1", "token", processId, program, build.productVersion, build.protocolVersion, build.fingerprint).toJson());
  }
}
