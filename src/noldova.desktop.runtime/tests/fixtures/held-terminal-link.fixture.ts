/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";

import { TerminalHostUnreachedException } from "../../src/exceptions/terminal-host-unreached.exception.js";
import type { IRuntimeClientListener } from "../../src/interfaces/i-runtime-client-listener.js";
import type { IRuntimePeerCheck } from "../../src/interfaces/i-runtime-peer-check.js";
import type { ITerminalHostConnector } from "../../src/interfaces/i-terminal-host-connector.js";
import { ClientSettings } from "../../src/models/client-settings.js";
import { Endpoint } from "../../src/models/endpoint.js";
import type { HeldTerminalName } from "../../src/models/held-terminal-name.js";
import { HeldTerminalStart } from "../../src/models/held-terminal-start.js";
import { RuntimeBuild } from "../../src/models/runtime-build.js";
import { TerminalHostOptions } from "../../src/models/terminal-host-options.js";
import { RuntimeClient } from "../../src/services/client/runtime-client.js";
import { DataDirectory } from "../../src/services/data-directory/data-directory.js";
import { DiscoveryReader } from "../../src/services/discovery/discovery.reader.js";
import { TerminalHost } from "../../src/services/terminal-host/terminal-host.js";
import { AnsweringPeerCheckFixture } from "./answering-peer-check.fixture.js";
import { HeldTerminalEnderFixture } from "./held-terminal-ender.fixture.js";
import { RecordingProcessEnderFixture } from "./recording-process-ender.fixture.js";
import { SocketFolderFixture } from "./socket-folder.fixture.js";
import { TextOutputFixture } from "./text-output.fixture.js";

export class HeldTerminalLinkFixture implements AsyncDisposable, ITerminalHostConnector {
  public static readonly ANY_RUNTIME: IRuntimePeerCheck = new AnsweringPeerCheckFixture(true);
  public static readonly ENDING_KILL: string = "ended({ exitCode: 0 });";

  private readonly socketFolder: SocketFolderFixture;
  private readonly dataDirectory: DataDirectory;

  public readonly libraryUrl: string;
  public readonly host: TerminalHost;

  public constructor(socketFolder: SocketFolderFixture, host: TerminalHost, dataDirectory: DataDirectory, libraryUrl: string) {
    this.socketFolder = socketFolder;
    this.host = host;
    this.dataDirectory = dataDirectory;
    this.libraryUrl = libraryUrl;
  }

  public static async createAsync(ender: RecordingProcessEnderFixture = new RecordingProcessEnderFixture()): Promise<HeldTerminalLinkFixture> {
    const folder = await SocketFolderFixture.createAsync("nol-tl-");
    const dataDirectory = new DataDirectory(path.join(folder.path, "data"));
    await mkdir(dataDirectory.discoveryFolder, { recursive: true });
    await mkdir(dataDirectory.logsFolder, { recursive: true });
    const libraryUrl = await HeldTerminalLinkFixture.writeLibraryAsync(folder.path);
    const host = await TerminalHost.startAsync(new TerminalHostOptions(dataDirectory, 60_000), process.platform, HeldTerminalLinkFixture.ANY_RUNTIME, new TextOutputFixture(),
      RuntimeBuild.identity, HeldTerminalEnderFixture.create(ender));
    return new HeldTerminalLinkFixture(folder, host, dataDirectory, libraryUrl);
  }

  public static async writeLibraryAsync(folder: string, kill: string = HeldTerminalLinkFixture.ENDING_KILL, name: string = "pty", processId: number = 7): Promise<string> {
    const library = path.join(folder, name);
    await mkdir(library, { recursive: true });
    await writeFile(path.join(library, "package.json"), JSON.stringify({ name: "echo-pty", main: "index.js" }));
    await writeFile(path.join(library, "index.js"), HeldTerminalLinkFixture.formatLibrary(kill, processId));
    return pathToFileURL(path.join(library, "index.js")).href;
  }

  private static formatLibrary(kill: string, processId: number): string {
    return [
      "exports.spawn = () => {",
      "  const data = new Set();",
      "  let ended = () => undefined;",
      "  let kills = 0;",
      "  return {",
      `    pid: ${processId},`,
      "    onData: t => { data.add(t); return { dispose: () => data.delete(t) }; },",
      "    onExit: t => { ended = t; return { dispose: () => undefined }; },",
      "    write: t => { if (t === \"exit\") ended({ exitCode: 3 }); else for (const listener of data) listener(t); },",
      "    resize() {}, pause() {}, resume() {},",
      `    kill() { kills++; ${kill} }`,
      "  };",
      "};"
    ].join("\n");
  }

  public get connector(): ITerminalHostConnector {
    return this;
  }

  public get folder(): string {
    return this.socketFolder.path;
  }

  public createStart(name: HeldTerminalName): HeldTerminalStart {
    return new HeldTerminalStart(name, this.libraryUrl, "/bin/sh", [], null, 80, 24, this.folder, {}, false);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.host.requestStop();
    await this.host.waitForStopAsync();
    await this.socketFolder[Symbol.asyncDispose]();
  }

  public async connectAsync(listener: IRuntimeClientListener): Promise<RuntimeClient> {
    const client = await this.findAsync(listener);
    if (Object.isNull(client))
      throw new TerminalHostUnreachedException();
    return client;
  }

  public async findAsync(listener: IRuntimeClientListener): Promise<RuntimeClient | null> {
    const discovery = await DiscoveryReader.readFileAsync(this.dataDirectory.terminalHostFile);
    return Object.isNull(discovery)
      ? null
      : RuntimeClient.connectAsync(Endpoint.parse(discovery.endpoint), discovery.token, RuntimeBuild.identity, "runtime", listener, new ClientSettings());
  }

  public async readProcessIdAsync(): Promise<number | null> {
    const discovery = await DiscoveryReader.readFileAsync(this.dataDirectory.terminalHostFile);
    return discovery?.processId ?? null;
  }

  public hasOtherHostsAsync(): Promise<boolean> {
    return Promise.resolve(false);
  }
}
