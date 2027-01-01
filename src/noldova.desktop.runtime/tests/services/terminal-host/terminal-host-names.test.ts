/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { chmod, lstat, mkdir, readdir, readFile, readlink, rename, symlink, writeFile } from "node:fs/promises";
import { createServer, Socket } from "node:net";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { BuildIdentity } from "@noldova/desktop.protocol";

import { EndpointUnavailableException } from "../../../src/exceptions/endpoint-unavailable.exception.js";
import { TerminalHostNameTakenException } from "../../../src/exceptions/terminal-host-name-taken.exception.js";
import { RuntimeBuild } from "../../../src/models/runtime-build.js";
import { RuntimeDiscovery } from "../../../src/models/runtime-discovery.js";
import { TerminalHostOptions } from "../../../src/models/terminal-host-options.js";
import { DataDirectory } from "../../../src/services/data-directory/data-directory.js";
import { DiscoveryReader } from "../../../src/services/discovery/discovery.reader.js";
import { TerminalHostNames } from "../../../src/services/terminal-host/terminal-host-names.js";
import { TerminalHostPlaces } from "../../../src/services/terminal-host/terminal-host-places.js";
import { AppearingFolderFixture } from "../../fixtures/appearing-folder.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { RefusedLinkFixture } from "../../fixtures/refused-link.fixture.js";
import { SocketFileFixture } from "../../fixtures/socket-file.fixture.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";

@TestClass
export class TerminalHostNamesTests {
  private static readonly OTHERS: Readonly<Record<string, (file: string, aside: string) => Promise<unknown>>> = {
    file: t => writeFile(t, "mine"),
    empty: t => writeFile(t, String.empty),
    folder: async t => {
      await mkdir(t);
      await writeFile(path.join(t, "mine.txt"), "mine");
    },
    emptyFolder: t => mkdir(t),
    link: async (t, aside) => {
      await writeFile(aside, TerminalHostNamesTests.formatRecord("linked"));
      await symlink(aside, t);
    },
    brokenLink: (t, aside) => symlink(aside, t),
    linkToFolder: async (t, aside) => {
      await mkdir(aside);
      await symlink(aside, t, "junction");
    }
  };

  @TestMethod
  public async makesTheRecordReplacesTheOneAnEarlierRunLeftAndTakesItAway(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hn-");
    const options = await TerminalHostNamesTests.createOptionsAsync(folder.path);
    const file = options.discoveryFile;
    const [earlier, text] = ["earlier", "new-token"].map(t => TerminalHostNamesTests.formatRecord(t, options));

    await TerminalHostNames.publishAsync(options, String(earlier), process.platform);
    const first = await readFile(file, "utf8");
    await TerminalHostNames.publishAsync(options, String(text), process.platform);
    const second = await readFile(file, "utf8");
    const names = await readdir(path.dirname(file));
    await TerminalHostNames.withdrawAsync(file, "another text");
    const kept = await readdir(path.dirname(file));
    await TerminalHostNames.withdrawAsync(file, String(text));
    await TerminalHostNames.withdrawAsync(file, String(text));

    Assert.areEqual(earlier, first);
    Assert.areEqual(text, second);
    Assert.areEqual("terminal-host.json", names.join(","));
    Assert.areEqual("terminal-host.json", kept.join(","));
    Assert.areEqual(0, (await readdir(path.dirname(file))).length);
  }

  @TestMethod
  public async replacesInASeparatePlaceOnlyARecordOfThatPlace(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hn-");
    const { own, moved, first } = new TerminalHostPlaces(new DataDirectory(folder.path), process.execPath, process.platform, RuntimeBuild.identity, 1_000, () => undefined);
    await mkdir(path.dirname(own.discoveryFile), { recursive: true });
    const other = new BuildIdentity("0.0.1", 1, "other");

    for (const [place, record, isReplaced] of [
      [own, TerminalHostNamesTests.formatRecord("a", own), true],
      [moved, TerminalHostNamesTests.formatRecord("b", moved, other), true],
      [own, TerminalHostNamesTests.formatRecord("c", own, other), false],
      [own, TerminalHostNamesTests.formatRecord("d", own, RuntimeBuild.identity, path.join(folder.path, "other-program")), false]
    ] as const) {
      await writeFile(place.discoveryFile, record);
      const publish = (): Promise<void> => TerminalHostNames.publishAsync(place, TerminalHostNamesTests.formatRecord("new", place), process.platform);
      if (isReplaced)
        await publish();
      else
        Assert.areEqual(place.discoveryFile, (await Assert.throwsAsync(publish, TerminalHostNameTakenException)).path);

      Assert.areEqual(isReplaced ? TerminalHostNamesTests.formatRecord("new", place) : record, await readFile(place.discoveryFile, "utf8"));
    }
    Assert.isTrue(first.discoveryFile !== own.discoveryFile);
  }

  @TestMethod
  public async replacesOnWindowsOnlyARecordAtAPortThatNamesThePlace(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hn-");
    const options = await TerminalHostNamesTests.createOptionsAsync(folder.path);
    const { own } = new TerminalHostPlaces(options.dataDirectory, process.execPath, "win32", RuntimeBuild.identity, 1_000, () => undefined);
    const other = new TerminalHostOptions(new DataDirectory(path.join(folder.path, "elsewhere")));
    const port = "tcp://127.0.0.1:1";
    const publish = (): Promise<void> => TerminalHostNames.publishAsync(options, TerminalHostNamesTests.formatText(port, options.socket), "win32");

    for (const [endpoint, place] of [[port, null], [port, own.socket], [port, other.socket], [port, "terminal-host.sock"], [options.socket, options.socket],
      ...["0", "65536", "1x", ""].map(t => [`tcp://127.0.0.1:${t}`, options.socket] as const)] as const) {
      const text = TerminalHostNamesTests.formatText(endpoint, place);
      await writeFile(options.discoveryFile, text);

      Assert.isTrue(await TerminalHostNames.holdsForeignRecordAsync(options, "win32"));
      await Assert.throwsAsync(publish, TerminalHostNameTakenException);
      Assert.areEqual(text, await readFile(options.discoveryFile, "utf8"));
    }
    await writeFile(options.discoveryFile, TerminalHostNamesTests.formatText(port, options.socket, "earlier"));
    Assert.isFalse(await TerminalHostNames.holdsForeignRecordAsync(options, "win32"));
    await publish();
    Assert.areEqual(TerminalHostNamesTests.formatText(port, options.socket), await readFile(options.discoveryFile, "utf8"));
  }

  @TestMethod
  public async leavesARecordWhoseAddressIsAnotherPlaces(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hn-");
    const options = await TerminalHostNamesTests.createOptionsAsync(folder.path);
    const elsewhere = TerminalHostNamesTests.formatRecord("a", new TerminalHostOptions(new DataDirectory(path.join(folder.path, "elsewhere"))));
    await writeFile(options.discoveryFile, elsewhere);

    await Assert.throwsAsync(() => TerminalHostNames.requireUsableAsync(options, process.platform), TerminalHostNameTakenException);
    await Assert.throwsAsync(() => TerminalHostNames.publishAsync(options, TerminalHostNamesTests.formatRecord("b", options), process.platform), TerminalHostNameTakenException);

    Assert.areEqual(elsewhere, await readFile(options.discoveryFile, "utf8"));
  }

  @TestMethod
  @TestData("file")
  @TestData("empty")
  @TestData("folder")
  @TestData("emptyFolder")
  @TestData("linkToFolder")
  public async leavesWhatElseHasTheRecordsNameAndSaysWhatToMove(kind: string): Promise<void> {
    await TerminalHostNamesTests.expectRecordRefusedAsync(kind);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  @TestData("link")
  @TestData("brokenLink")
  public async leavesALinkAtTheRecordsName(kind: string): Promise<void> {
    await TerminalHostNamesTests.expectRecordRefusedAsync(kind);
  }

  @TestMethod
  public async neverWritesOverWhatTakesTheRecordsNameAtTheLastMoment(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hn-");
    const options = await TerminalHostNamesTests.createOptionsAsync(folder.path);
    const file = options.discoveryFile;
    let refused: TerminalHostNameTakenException;
    {
      using appearing = new AppearingFolderFixture("terminal-host.json", true);
      refused = await Assert.throwsAsync(() => TerminalHostNames.publishAsync(options, TerminalHostNamesTests.formatRecord("a", options), process.platform), TerminalHostNameTakenException);
      Assert.isTrue(appearing.hasAppeared);
    }

    Assert.isTrue(refused.isFolder);
    Assert.areEqual("terminal-host.json", (await readdir(path.dirname(file))).join(","));
    Assert.areEqual(0, (await readdir(file)).length);
  }

  @TestMethod
  @TestData("file")
  @TestData("folder")
  @TestData("emptyFolder")
  public async leavesWhatElseHasTheSocketsName(kind: string): Promise<void> {
    await TerminalHostNamesTests.expectSocketRefusedAsync(kind);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  @TestData("link")
  @TestData("brokenLink")
  public async leavesALinkAtTheSocketsName(kind: string): Promise<void> {
    await TerminalHostNamesTests.expectSocketRefusedAsync(kind);
  }

  @TestMethod
  public async replacesOffWindowsOnlyARecordAtThePlacesSocket(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hn-");
    const options = await TerminalHostNamesTests.createOptionsAsync(folder.path);
    const publish = (): Promise<void> => TerminalHostNames.publishAsync(options, TerminalHostNamesTests.formatText(options.socket, options.socket), "linux");
    const refused = TerminalHostNamesTests.formatText("tcp://127.0.0.1:1", options.socket);
    await writeFile(options.discoveryFile, refused);

    await Assert.throwsAsync(publish, TerminalHostNameTakenException);
    const kept = await readFile(options.discoveryFile, "utf8");
    await writeFile(options.discoveryFile, TerminalHostNamesTests.formatText(options.socket, options.socket, "earlier"));
    await TerminalHostNames.requireUsableAsync(options, "linux");
    await publish();

    Assert.areEqual(refused, kept);
    Assert.areEqual(TerminalHostNamesTests.formatText(options.socket, options.socket), await readFile(options.discoveryFile, "utf8"));
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async leavesAnAbandonedSocketItMayNotOpen(): Promise<void> {
    await using _sockets = new SocketFileFixture();
    await using folder = await SocketFolderFixture.createAsync("nol-hn-");
    const abandoned = path.join(folder.path, "abandoned");
    const server = createServer();
    await new Promise<void>(resolve => server.listen(path.join(folder.path, "first"), resolve));
    await rename(path.join(folder.path, "first"), abandoned);
    await new Promise<void>(resolve => server.close(() => resolve()));
    await chmod(abandoned, 0);

    await Assert.throwsAsync(() => TerminalHostNames.clearSocketAsync(abandoned), EndpointUnavailableException);

    Assert.isTrue((await lstat(abandoned)).isSocket());
  }

  @TestMethod
  public async removesOnlyASocketThatRefusesAConnection(): Promise<void> {
    await using _sockets = new SocketFileFixture();
    await using folder = await SocketFolderFixture.createAsync("nol-hn-");
    const abandoned = path.join(folder.path, "abandoned");
    const server = createServer();
    await new Promise<void>(resolve => server.listen(path.join(folder.path, "first"), resolve));
    await rename(path.join(folder.path, "first"), abandoned);

    await Assert.throwsAsync(() => TerminalHostNames.clearSocketAsync(abandoned), EndpointUnavailableException);
    const isKept = (await lstat(abandoned)).isSocket();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await TerminalHostNames.clearSocketAsync(abandoned);
    await TerminalHostNames.clearSocketAsync(abandoned);

    Assert.isTrue(isKept);
    Assert.areEqual(0, (await readdir(folder.path)).length);
  }

  @TestMethod
  public async leavesASocketWhoseConnectionAnswersNothingInTime(): Promise<void> {
    await using _sockets = new SocketFileFixture();
    await using folder = await SocketFolderFixture.createAsync("nol-hn-");
    const socket = path.join(folder.path, "silent");
    const server = createServer();
    await new Promise<void>(resolve => server.listen(socket, resolve));
    const waiting = mock.method(Socket.prototype, "setTimeout", function (this: Socket, _timeout: number, onTimeout?: () => void): Socket {
      onTimeout?.();
      return this;
    });
    try {
      await Assert.throwsAsync(() => TerminalHostNames.clearSocketAsync(socket), EndpointUnavailableException);
      Assert.isTrue((await lstat(socket)).isSocket());
    }
    finally {
      waiting.mock.restore();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  }

  @TestMethod
  public async passesOnWhyARecordCannotBeRead(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hn-");
    const options = await TerminalHostNamesTests.createOptionsAsync(folder.path);
    await writeFile(options.discoveryFile, TerminalHostNamesTests.formatRecord("a", options));
    const refused = new Error("EACCES: permission denied");
    const reading = mock.method(DiscoveryReader, "readFileAsync", () => Promise.reject(refused));
    try {
      const failure = await Assert.throwsAsync(() => TerminalHostNames.requireUsableAsync(options, process.platform), Error);

      Assert.areEqual(refused, failure);
    }
    finally {
      reading.mock.restore();
    }
  }

  @TestMethod
  public async makesTheRecordByCopyWhereNoLinkCanBeMadeAndLeavesNothingWhenThatFailsToo(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hn-");
    const options = await TerminalHostNamesTests.createOptionsAsync(folder.path);
    const text = TerminalHostNamesTests.formatRecord("a", options);
    let failure: Error;
    {
      using _refused = new RefusedLinkFixture("ENOSPC");
      failure = await Assert.throwsAsync(() => TerminalHostNames.publishAsync(options, text, process.platform), Error);
    }
    const left = await readdir(path.dirname(options.discoveryFile));
    {
      using _refused = new RefusedLinkFixture(null);
      await TerminalHostNames.publishAsync(options, text, process.platform);
    }

    Assert.isTrue(failure.message.startsWith("ENOSPC"), failure.message);
    Assert.areEqual(0, left.length);
    Assert.areEqual(text, await readFile(options.discoveryFile, "utf8"));
    Assert.areEqual("terminal-host.json", (await readdir(path.dirname(options.discoveryFile))).join(","));
  }

  private static async expectSocketRefusedAsync(kind: string): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hn-");
    const options = new TerminalHostOptions(new DataDirectory(folder.path));
    await mkdir(path.dirname(options.socket), { recursive: true });
    await TerminalHostNamesTests.OTHERS[kind]?.(options.socket, path.join(folder.path, "aside"));
    const before = await TerminalHostNamesTests.describeAsync(options.socket);

    const refused = await Assert.throwsAsync(() => TerminalHostNames.requireUsableAsync(options, "linux"), TerminalHostNameTakenException);
    await Assert.throwsAsync(() => TerminalHostNames.clearSocketAsync(options.socket), TerminalHostNameTakenException);
    await TerminalHostNames.requireUsableAsync(options, "win32");

    Assert.areEqual(options.socket, refused.path);
    Assert.areEqual(before, await TerminalHostNamesTests.describeAsync(options.socket));
  }

  private static async expectRecordRefusedAsync(kind: string): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-hn-");
    const options = new TerminalHostOptions(new DataDirectory(folder.path));
    await mkdir(path.dirname(options.discoveryFile), { recursive: true });
    await TerminalHostNamesTests.OTHERS[kind]?.(options.discoveryFile, path.join(folder.path, "aside"));
    const before = await TerminalHostNamesTests.describeAsync(options.discoveryFile);
    const isFolder = kind === "folder" || kind === "emptyFolder";

    const refused = await Assert.throwsAsync(() => TerminalHostNames.requireUsableAsync(options, process.platform), TerminalHostNameTakenException);
    await Assert.throwsAsync(() => TerminalHostNames.publishAsync(options, TerminalHostNamesTests.formatRecord("a", options), process.platform), TerminalHostNameTakenException);
    if (kind.startsWith("link"))
      await TerminalHostNames.withdrawAsync(options.discoveryFile, TerminalHostNamesTests.formatRecord("linked"));

    Assert.areEqual(`Move this ${isFolder ? "folder" : "file"} away, since terminals need its place: ${options.discoveryFile}`, refused.message);
    Assert.areEqual(before, await TerminalHostNamesTests.describeAsync(options.discoveryFile));
    Assert.areEqual("terminal-host.json", (await readdir(path.dirname(options.discoveryFile))).join(","));
  }

  private static async describeAsync(target: string): Promise<string> {
    const stats = await lstat(target);
    const content = stats.isSymbolicLink() ? readlink(target) : stats.isDirectory() ? readdir(target) : readFile(target, "utf8");
    return `${stats.ino} ${stats.mode} ${String(await content)}`;
  }

  private static async createOptionsAsync(folder: string): Promise<TerminalHostOptions> {
    const options = new TerminalHostOptions(new DataDirectory(folder));
    await mkdir(path.dirname(options.discoveryFile), { recursive: true });
    return options;
  }

  private static formatRecord(token: string, options: TerminalHostOptions | null = null, identity: BuildIdentity = RuntimeBuild.identity, program: string = process.execPath): string {
    const { productVersion, protocolVersion, fingerprint } = identity;
    const endpoint = Object.isNull(options) || process.platform === "win32" ? "tcp://127.0.0.1:1" : options.socket;
    return `${JSON.stringify(new RuntimeDiscovery(endpoint, token, 4343, program, productVersion, protocolVersion, fingerprint, options?.socket ?? null).toJson())}\n`;
  }

  private static formatText(endpoint: string, place: string | null, token: string = "token"): string {
    const { productVersion, protocolVersion, fingerprint } = RuntimeBuild.identity;
    return `${JSON.stringify(new RuntimeDiscovery(endpoint, token, 4343, process.execPath, productVersion, protocolVersion, fingerprint, place).toJson())}\n`;
  }
}
