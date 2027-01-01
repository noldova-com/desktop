/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import {
  type BuildIdentity, Event, Handshake, NotificationBroadcast, NotificationPost, NotificationReference, NotificationSeverity, NotificationState, NotificationsQuery, QualifiedName, Request, Response,
  ShellClients, ShellMethods, WireDecoder
} from "@noldova/desktop.protocol";
import {
  DataDirectory, DiscoveryReader, Endpoint, ProcessPresence, type RuntimeDiscovery, RuntimeEntry, RuntimeHost, RuntimeOptions, ServerSettings
} from "@noldova/desktop.runtime";

import { HostDiscoveryMissingException } from "../exceptions/host-discovery-missing.exception.js";
import { HostNotStartedException } from "../exceptions/host-not-started.exception.js";
import { HandshakeAnswerFixture } from "./handshake-answer.fixture.js";
import { ListedAndPostedFixture } from "./listed-and-posted.fixture.js";
import type { ModuleSourceFixture } from "./module-source.fixture.js";
import { RawConnectionFixture } from "./raw-connection.fixture.js";
import { ReadMessagesFixture } from "./read-messages.fixture.js";
import { SocketFolderFixture } from "./socket-folder.fixture.js";

export class RuntimeHostFixture implements AsyncDisposable {
  public static readonly DEVICE: string = "00000000-0000-4000-8000-000000000001";
  public static readonly PART: string = [
    "import { mkdir, writeFile } from \"node:fs/promises\";",
    "import path from \"node:path\";",
    String.empty,
    "export class RuntimePart {",
    "  async activateAsync(context) {",
    "    this.folder = context.moduleFolder;",
    "    context.registerMethod(`${context.moduleId}.echo`, { handleAsync: async request => request.payload });",
    "  }",
    String.empty,
    "  async deactivateAsync() {",
    "    await mkdir(this.folder, { recursive: true });",
    "    await writeFile(path.join(this.folder, \"deactivated\"), \"yes\");",
    "  }",
    "}",
    String.empty
  ].join("\n");

  private readonly connections: RawConnectionFixture[] = [];
  private readonly permissionsModule: string | null;
  private readonly microphoneModule: string | null;
  private currentHost: RuntimeHost | null = null;

  public readonly root: string;
  public readonly dataDirectory: DataDirectory;

  private constructor(root: string, permissionsModule: string | null, microphoneModule: string | null) {
    this.root = root;
    this.permissionsModule = permissionsModule;
    this.microphoneModule = microphoneModule;
    this.dataDirectory = new DataDirectory(path.join(root, "data"));
  }

  public get host(): RuntimeHost {
    if (Object.isNull(this.currentHost))
      throw new HostNotStartedException();
    return this.currentHost;
  }

  public static async createAsync(permissionsModule: string | null = null, microphoneModule: string | null = null): Promise<RuntimeHostFixture> {
    return new RuntimeHostFixture((await SocketFolderFixture.createAsync("nol-host-")).path, permissionsModule, microphoneModule);
  }

  public async startAsync(idleGraceMilliseconds: number = 30_000, declarationsFile?: string, takeoverMilliseconds?: number,
    environment: NodeJS.ProcessEnv = process.env, serverSettings: ServerSettings = new ServerSettings(), installationFolder: string | null = null,
    presence: ProcessPresence = ProcessPresence.create(process.platform), startLogName: string | null = null, launchTimeoutMilliseconds?: number,
    settingsSource: DataDirectory | null = null): Promise<RuntimeHost> {
    const declared = Object.isUndefined(declarationsFile) ? await this.writeNoModulesAsync() : declarationsFile;
    const options = new RuntimeOptions(this.dataDirectory, idleGraceMilliseconds, serverSettings, declared, startLogName, takeoverMilliseconds, installationFolder, launchTimeoutMilliseconds,
      settingsSource, this.permissionsModule, this.microphoneModule);
    this.currentHost = await RuntimeHost.startAsync(options, process.platform, environment, presence);
    return this.currentHost;
  }

  public async writeModulesAsync(modules: readonly ModuleSourceFixture[], webViewModules: readonly string[] = [],
    modulesOff: readonly string[] = [], toolUpdateModules: readonly string[] = [], terminalModules: readonly string[] = []): Promise<string> {
    const folder = path.join(this.root, "build");
    await mkdir(folder, { recursive: true });
    const declarations = [];
    for (const { id, source } of modules) {
      const file = path.join(folder, `${id}.mjs`);
      if (!Object.isNull(source))
        await writeFile(file, source);
      declarations.push({ id, version: "0.0.1", displayName: id, description: id, dependencies: {}, runtimePackage: pathToFileURL(file).href, contributes: { methods: [`${id}.echo`], commands: [`${id}.tick`, `${id}.pause`], notifications: [`${id}.alarm`], ...modulesOff.includes(id) ? { settings: [`${id}.enabled`] } : {} }, ...webViewModules.includes(id) ? { webViews: {} } : {},
        ...toolUpdateModules.includes(id) ? { toolUpdates: true } : {},
        ...terminalModules.includes(id) ? { pseudoTerminals: true } : {},
        ...modulesOff.includes(id) ? {
          settings: [{ name: `${id}.enabled`, title: "Enabled", description: "Turns it on.", type: { kind: "Boolean" }, default: false, locality: "Shared", scopes: [], page: "Notes", group: "Notes" }],
          switchSetting: `${id}.enabled`
        } : {} });
    }
    const declarationsFile = path.join(folder, "declarations.json");
    await writeFile(declarationsFile, JSON.stringify({ formatVersion: 2, modules: declarations }));
    return declarationsFile;
  }

  public async readDiscoveryAsync(): Promise<RuntimeDiscovery> {
    const discovery = await DiscoveryReader.readAsync(this.dataDirectory);
    if (Object.isNull(discovery))
      throw new HostDiscoveryMissingException();
    return discovery;
  }

  public async handshakeAsync(client: string, identity: BuildIdentity, answersDevice: boolean = client === ShellClients.mainProcess): Promise<HandshakeAnswerFixture> {
    const discovery = await this.readDiscoveryAsync();
    const connection = await RawConnectionFixture.connectAsync(Endpoint.parse(discovery.endpoint));
    this.connections.push(connection);
    if (answersDevice)
      connection.answerDevice(RuntimeHostFixture.DEVICE);
    connection.sendMessages(new Handshake(`${client}:0`, identity, discovery.token, client));
    return new HandshakeAnswerFixture(connection, await connection.readResponseAsync());
  }

  public static createAlarm(title: string, kind: string = "clock.alarm"): NotificationPost {
    return new NotificationPost(QualifiedName.parse(kind), "window", title, null, NotificationSeverity.Warning, null, [], null);
  }

  public static async readMessagesAsync(connection: RawConnectionFixture, count: number): Promise<ReadMessagesFixture> {
    const responses = new Map<string, Response>();
    const events: Event[] = [];
    for (let index = 0; index < count; index++) {
      const message = new WireDecoder().decode(await connection.readTextAsync());
      if (message instanceof Response)
        responses.set(String(message.id), message);
      else if (message instanceof Event)
        events.push(message);
    }
    return new ReadMessagesFixture(responses, events);
  }

  public static async readAnswerAsync(connection: RawConnectionFixture): Promise<Response> {
    for (;;) {
      const message = new WireDecoder().decode(await connection.readTextAsync());
      if (message instanceof Response)
        return message;
    }
  }

  public static async readResponsesAsync(connection: RawConnectionFixture, count: number): Promise<Map<string, Response>> {
    const responses = new Map<string, Response>();
    for (let index = 0; index < count; index++) {
      const response = await connection.readResponseAsync();
      responses.set(String(response.id), response);
    }
    return responses;
  }

  public static async callAsync(connection: RawConnectionFixture, id: string, method: QualifiedName, payload: JsonValue): Promise<Response> {
    connection.sendMessages(new Request(id, method, payload));
    return await connection.readAnswerAsync(id);
  }

  public static async listAndPostAsync(connection: RawConnectionFixture): Promise<ListedAndPostedFixture> {
    const listed = await RuntimeHostFixture.callAsync(connection, "main:1", ShellMethods.notifications, new NotificationsQuery("laptop").toJson());
    const synced = NotificationState.fromJson(listed.payload).notifications[0]?.id ?? String.empty;
    connection.sendMessages(new Request("main:2", ShellMethods.postNotification, RuntimeHostFixture.createAlarm("Posted").toJson()));
    const event = await connection.readEventAsync();
    const posted = NotificationReference.fromJson((await connection.readResponseAsync()).payload).id;
    return new ListedAndPostedFixture(synced, posted, event);
  }

  public static formatTitles(payload: JsonValue, synced: string, posted: string): string {
    const name = (id: string): string => id === synced ? "synced" : id === posted ? "posted" : id;
    return NotificationBroadcast.fromJson(payload).notifications.map(t => `${name(t.id)}:${t.post.title}`).join(",");
  }

  public static createNotificationPart(): string {
    const protocol = import.meta.resolve("@noldova/desktop.protocol");
    return [
      `import { CommandRun, NotificationAction, NotificationPost, QualifiedName } from ${JSON.stringify(protocol)};`,
      String.empty,
      "export class RuntimePart {",
      "  async activateAsync(context) {",
      "    const tick = new NotificationAction(\"Tick\", new CommandRun(QualifiedName.parse(\"clock.tick\"), null));",
      "    context.postNotification(new NotificationPost(QualifiedName.parse(\"clock.alarm\"), null, \"Synced\", null, \"Success\", null, [tick], 1));",
      "  }",
      String.empty,
      "  async deactivateAsync() {",
      "  }",
      "}",
      String.empty
    ].join("\n");
  }

  public static createCommandPart(): string {
    const api = pathToFileURL(path.join(path.dirname(RuntimeEntry.entryPath), "..", "api", "index.js")).href;
    return [
      `import { RuntimeCommand } from ${JSON.stringify(api)};`,
      String.empty,
      "export class RuntimePart {",
      "  async activateAsync(context) {",
      "    const tick = new RuntimeCommand(\"clock.tick\", \"Tick\", \"timer\", \"Mod+Alt+T\", { handleAsync: async request => ({ client: request.client, window: request.window, windowKey: request.windowKey, arguments: request.payload }) });",
      "    const pause = new RuntimeCommand(\"clock.pause\", \"Pause\", null, null, { handleAsync: async () => {",
      "      tick.setEnabled(false);",
      "      return null;",
      "    } }, false);",
      "    context.registerCommand(tick);",
      "    context.registerCommand(pause);",
      "  }",
      String.empty,
      "  async deactivateAsync() {",
      "  }",
      "}",
      String.empty
    ].join("\n");
  }

  public static createWorkPart(): string {
    const api = pathToFileURL(path.join(path.dirname(RuntimeEntry.entryPath), "..", "api", "index.js")).href;
    return [
      "import { writeFileSync } from \"node:fs\";",
      "import path from \"node:path\";",
      String.empty,
      `import { RuntimeCommand } from ${JSON.stringify(api)};`,
      String.empty,
      "export class RuntimePart {",
      "  async activateAsync(context) {",
      "    context.registerCommand(new RuntimeCommand(\"clock.tick\", \"Tick\", \"timer\", \"Mod+Alt+T\", { handleAsync: async () => {",
      "      const folder = await context.getWorkFolderAsync();",
      "      const work = context.beginWork(\"Ticking\");",
      "      context.log.write(\"Ticking began\");",
      "      work.signal.addEventListener(\"abort\", () => {",
      "        writeFileSync(path.join(folder, \"aborted\"), \"\");",
      "        work[Symbol.dispose]();",
      "      });",
      "      return null;",
      "    } }));",
      "  }",
      String.empty,
      "  async deactivateAsync() {",
      "  }",
      "}",
      String.empty
    ].join("\n");
  }

  public static async runAsync(test: (fixture: RuntimeHostFixture) => Promise<void>, permissionsModule: string | null = null): Promise<void> {
    await using fixture = await RuntimeHostFixture.createAsync(permissionsModule);
    await test(fixture);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    for (const connection of this.connections)
      connection[Symbol.dispose]();
    if (!Object.isNull(this.currentHost)) {
      this.currentHost.requestStop("test");
      await this.currentHost.waitForStopAsync().catch(() => undefined);
    }
    await rm(this.root, { recursive: true, force: true, maxRetries: 20, retryDelay: 25 });
  }

  private async writeNoModulesAsync(): Promise<string> {
    const declarationsFile = path.join(this.root, "no-modules.json");
    await writeFile(declarationsFile, JSON.stringify({ formatVersion: 2, modules: [] }));
    return declarationsFile;
  }
}
