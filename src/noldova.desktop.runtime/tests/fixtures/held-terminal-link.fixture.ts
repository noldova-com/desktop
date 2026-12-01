/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, writeFile } from "node:fs/promises";
import type { Socket } from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";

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
import { SocketFolderFixture } from "./socket-folder.fixture.js";
import { TextOutputFixture } from "./text-output.fixture.js";

export class HeldTerminalLinkFixture implements AsyncDisposable {
  private static readonly ANY_RUNTIME: IRuntimePeerCheck = { accept: (_socket: Socket) => undefined, isRuntimeAsync: () => Promise.resolve(true) };
  private static readonly ECHO_LIBRARY: string = [
    "exports.spawn = () => {",
    "  const data = new Set();",
    "  let ended = () => undefined;",
    "  return {",
    "    pid: 7,",
    "    onData: t => { data.add(t); return { dispose: () => data.delete(t) }; },",
    "    onExit: t => { ended = t; return { dispose: () => undefined }; },",
    "    write: t => { for (const listener of data) listener(t); },",
    "    resize() {}, pause() {}, resume() {},",
    "    kill() { ended({ exitCode: 0 }); }",
    "  };",
    "};"
  ].join("\n");

  private readonly socketFolder: SocketFolderFixture;
  private readonly dataDirectory: DataDirectory;

  public readonly libraryUrl: string;
  public readonly host: TerminalHost;
  public readonly connector: ITerminalHostConnector;

  public constructor(socketFolder: SocketFolderFixture, host: TerminalHost, dataDirectory: DataDirectory, libraryUrl: string) {
    this.socketFolder = socketFolder;
    this.host = host;
    this.dataDirectory = dataDirectory;
    this.libraryUrl = libraryUrl;
    this.connector = { connectAsync: t => this.connectAsync(t) };
  }

  public static async createAsync(): Promise<HeldTerminalLinkFixture> {
    const folder = await SocketFolderFixture.createAsync("nol-tl-");
    const dataDirectory = new DataDirectory(path.join(folder.path, "data"));
    await mkdir(dataDirectory.discoveryFolder, { recursive: true });
    await mkdir(dataDirectory.logsFolder, { recursive: true });
    const library = path.join(folder.path, "pty");
    await mkdir(library, { recursive: true });
    await writeFile(path.join(library, "package.json"), JSON.stringify({ name: "echo-pty", main: "index.js" }));
    await writeFile(path.join(library, "index.js"), HeldTerminalLinkFixture.ECHO_LIBRARY);
    const host = await TerminalHost.startAsync(new TerminalHostOptions(dataDirectory, 60_000), process.platform, HeldTerminalLinkFixture.ANY_RUNTIME, new TextOutputFixture());
    return new HeldTerminalLinkFixture(folder, host, dataDirectory, pathToFileURL(path.join(library, "index.js")).href);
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

  private async connectAsync(listener: IRuntimeClientListener): Promise<RuntimeClient> {
    const discovery = await DiscoveryReader.readFileAsync(this.dataDirectory.terminalHostFile);
    return RuntimeClient.connectAsync(Endpoint.parse(discovery?.endpoint ?? String.empty), discovery?.token ?? String.empty, RuntimeBuild.identity, "runtime",
      listener, new ClientSettings());
  }
}
