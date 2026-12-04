/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { link, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert } from "@noldova/context.testing";
import { BuildIdentity, QualifiedName, SettingDefinition, SettingLocality, SettingType } from "@noldova/desktop.protocol";
import { DataDirectory, FolderCreation, ProductInfo, RuntimeBuild, RuntimeEntry } from "@noldova/desktop.runtime";

import { WaitFixture } from "./wait.fixture.js";

export class ProbeBuildFixture implements AsyncDisposable {
  public static readonly PARTS_LOG: string = "parts.log";
  public static readonly CLI_WAITING_MARKER: string = "cli-waiting";
  public static readonly STALLED_MARKER: string = "stalled";
  public static readonly SLOW_MARKER: string = "slow";
  public static readonly SLOW_RELEASE: string = "slow-released";
  public static readonly SLOW_STICKS: string = "slow-sticks";
  public static readonly CALL_WAITING_MARKER: string = "call-waiting";
  public static readonly CALL_RELEASE: string = "call-released";
  public static readonly ASK_WAITING_MARKER: string = "ask-waiting";
  public static readonly ASK_ENDED_MARKER: string = "ask-ended";
  public static readonly CLEANUP_SENT_MARKER: string = "cleanup-sent";
  public static readonly CLEANED_UP_MARKER: string = "cleaned-up";
  private static readonly WAITING_MARKER: string = "waiting";
  private static readonly RELEASE_MARKER: string = "released";
  private static readonly DEAF_MARKER: string = "deaf";
  private static readonly HELD_MARKER: string = "held";
  private static readonly WAIT_LIMIT: number = 15_000;
  private static readonly MARK: string = "yes";
  private static readonly RENAME_ATTEMPTS: number = 40;
  private static readonly RENAME_PAUSE: number = 50;
  private static readonly LOCKED_CODES: readonly string[] = ["EPERM", "EACCES", "EBUSY"];
  private static readonly RENAME_WHOLE: string = [
    "const renameWhole = (from, to) => {",
    "  const pause = new Int32Array(new SharedArrayBuffer(4));",
    "  for (let attempt = 1; ; attempt++) {",
    "    try { renameSync(from, to); return; }",
    `    catch (error) { if (attempt >= ${ProbeBuildFixture.RENAME_ATTEMPTS} || !${JSON.stringify(ProbeBuildFixture.LOCKED_CODES)}.includes(error.code)) throw error; }`,
    `    Atomics.wait(pause, 0, 0, ${ProbeBuildFixture.RENAME_PAUSE});`,
    "  }",
    "};"
  ].join("\n");
  private static readonly PROBE_PART: string = [
    "import { existsSync, readFileSync, renameSync, writeFileSync } from \"node:fs\";",
    "import { Socket } from \"node:net\";",
    "import path from \"node:path\";",
    "import { RuntimeCommand } from \"@noldova/desktop.runtime\";",
    ProbeBuildFixture.RENAME_WHOLE,
    `const mark = file => { writeFileSync(\`\${file}.part\`, "${ProbeBuildFixture.MARK}"); renameWhole(\`\${file}.part\`, file); };`,
    `const isMarked = file => existsSync(file) && readFileSync(file, "utf8") === "${ProbeBuildFixture.MARK}";`,
    "export class RuntimePart {",
    "  migrations = [];",
    "  async activateAsync(context) {",
    `    const deaf = path.join(context.moduleFolder, "${ProbeBuildFixture.DEAF_MARKER}");`,
    `    const held = path.join(context.moduleFolder, "${ProbeBuildFixture.HELD_MARKER}");`,
    "    const emit = Socket.prototype.emit;",
    "    let kept = null;",
    "    Socket.prototype.emit = function (name, ...rest) {",
    "      const text = name === \"data\" ? String(rest[0]) : \"\";",
    "      if (text.length > 0 && existsSync(deaf) && text.includes(`\"${readFileSync(deaf, \"utf8\")}\"`)) { kept = { socket: this, rest }; mark(held); return true; }",
    "      if (kept?.socket === this && text.includes('\"Cancel\"')) { emit.call(this, name, ...kept.rest); kept = null; }",
    "      return emit.call(this, name, ...rest);",
    "    };",
    "    context.registerCommand(new RuntimeCommand(\"probe.block\", \"Block\", null, null, {",
    `      handleAsync: async () => { mark(path.join(context.moduleFolder, "${ProbeBuildFixture.WAITING_MARKER}"));`,
    `        const pause = new Int32Array(new SharedArrayBuffer(4)); const deadline = Date.now() + ${ProbeBuildFixture.WAIT_LIMIT};`,
    `        while (!isMarked(path.join(context.moduleFolder, "${ProbeBuildFixture.RELEASE_MARKER}"))) {`,
    `          if (Date.now() > deadline) throw new Error("The probe's block was not released within ${ProbeBuildFixture.WAIT_LIMIT} ms.");`,
    "          Atomics.wait(pause, 0, 0, 20); }",
    "        return null; }",
    "    }));",
    "    context.registerCommand(new RuntimeCommand(\"probe.echo\", \"Echo\", null, null, { handleAsync: async t => t.payload }));",
    "    context.registerCommand(new RuntimeCommand(\"probe.fail\", \"Fail\", null, null, {",
    "      handleAsync: async () => { throw new Error(\"The probe broke.\"); }",
    "    }));",
    "    context.registerCommand(new RuntimeCommand(\"probe.wait\", \"Wait\", null, null, {",
    `      handleAsync: async t => { mark(path.join(context.moduleFolder, "${ProbeBuildFixture.WAITING_MARKER}"));`,
    "        await new Promise(resolve => t.signal.addEventListener(\"abort\", resolve)); return null; }",
    "    }));",
    "    context.registerMethod(\"probe.ping\", { handleAsync: async t => ({ pong: t.payload }) });",
    "    context.registerMethod(\"probe.client\", { handleAsync: async t => t.client });",
    "    context.registerMethod(\"probe.hang\", { handleAsync: () => new Promise(() => undefined) });",
    "    const notices = context.declareEvent(\"probe.noticed\");",
    "    const replies = context.declareEvent(\"probe.replied\");",
    "    context.registerMethod(\"probe.reply\", {",
    "      handleAsync: async t => { notices.publishTo(t.connection, null, t.payload); replies.publishTo(t.connection, null, t.payload); return null; }",
    "    });",
    "  }",
    "  async deactivateAsync() {}",
    "}"
  ].join("\n");
  private static readonly LOGGING_PART: string = [
    "import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from \"node:fs\";",
    "const log = new URL(\"./parts.log\", import.meta.url);",
    ProbeBuildFixture.RENAME_WHOLE,
    `const isMarked = file => existsSync(file) && readFileSync(file, "utf8") === "${ProbeBuildFixture.MARK}";`,
    "export class LoggingPart {",
    "  constructor(id) { this.id = id; }",
    "  async activateAsync(context) { this.log(\"activate\"); await this.register(context); }",
    "  async deactivateAsync() { this.log(\"deactivate\"); }",
    "  log(action) { appendFileSync(log, `${action} ${this.id}\\n`); }",
    "  register() {}",
    "}",
    "export async function waitForFileAsync(name, signal) {",
    "  const file = new URL(`./${name}`, import.meta.url);",
    `  const deadline = Date.now() + ${ProbeBuildFixture.WAIT_LIMIT};`,
    "  while (!isMarked(file)) {",
    "    signal?.throwIfAborted();",
    `    if (Date.now() > deadline) throw new Error(\`\${name} did not appear within ${ProbeBuildFixture.WAIT_LIMIT} ms.\`);`,
    "    await new Promise(resolve => setTimeout(resolve, 20));",
    "  }",
    "}",
    "export function mark(name) {",
    "  const file = new URL(`./${name}`, import.meta.url);",
    "  const part = new URL(`./${name}.part`, import.meta.url);",
    `  writeFileSync(part, "${ProbeBuildFixture.MARK}");`,
    "  renameWhole(part, file);",
    "}"
  ].join("\n");
  private static readonly PROBE_CLI_PART: string = [
    "import { CliCommandException, CliCommandResult, UsageException } from \"@noldova/desktop.cli\";",
    "import { LoggingPart, mark, waitForFileAsync } from \"./logging-part.mjs\";",
    "export class CliPart extends LoggingPart {",
    "  constructor() { super(\"probe\"); }",
    "  register(context) {",
    "    context.registerCommand(\"probe.echoValues\", { handleAsync: async values => new CliCommandResult(values, JSON.stringify(values)) });",
    "    context.registerCommand(\"probe.callRuntime\", {",
    "      handleAsync: async (values, signal) => { const answer = await context.requestAsync(\"probe.ping\", values.text, signal);",
    "        return new CliCommandResult(answer, `The runtime answered ${answer.pong}.\\n`); }",
    "    });",
    "    context.registerCommand(\"probe.callMissing\", { handleAsync: (values, signal) => context.requestAsync(\"probe.missing\", null, signal) });",
    "    context.registerCommand(\"probe.callMalformed\", { handleAsync: (values, signal) => context.requestAsync(\"nodot\", null, signal) });",
    "    context.registerCommand(\"probe.callOther\", { handleAsync: (values, signal) => context.requestAsync(\"needy.secret\", null, signal) });",
    "    context.registerCommand(\"probe.useSecrets\", {",
    "      handleAsync: async (values, signal) => { const refusal = await context.secrets.saveAsync(\"needy.token\", \"s3cret\", signal).catch(t => t.message);",
    "        const steps = [() => context.secrets.saveAsync(\"probe.token\", \"s3cret\", signal), () => context.secrets.isSetAsync(\"probe.token\", signal),",
    "          () => context.secrets.removeAsync(\"probe.token\", signal), () => context.secrets.isSetAsync(\"probe.token\", signal)];",
    "        const results = [];",
    "        for (const step of steps) results.push(await step().then(t => t ?? null, t => t.message));",
    "        return new CliCommandResult({ refusal, results, reads: \"readAsync\" in context.secrets }, \"\"); }",
    "    });",
    "    context.registerCommand(\"probe.throwPlain\", { handleAsync: async () => { throw new Error(\"The probe tripped.\"); } });",
    "    context.registerCommand(\"probe.callLater\", {",
    `      handleAsync: async (values, signal) => { mark("${ProbeBuildFixture.CALL_WAITING_MARKER}");`,
    `        await waitForFileAsync("${ProbeBuildFixture.CALL_RELEASE}", signal); return await context.requestAsync("probe.ping", "late", signal); }`,
    "    });",
    `    context.registerCommand("probe.waitForever", { handleAsync: () => { mark("${ProbeBuildFixture.CLI_WAITING_MARKER}"); return new Promise(() => undefined); } });`,
    "    const tidyAsync = async (method, signal) => {",
    `      mark("${ProbeBuildFixture.CLI_WAITING_MARKER}"); await new Promise(resolve => signal.addEventListener("abort", resolve, { once: true }));`,
    `      mark("${ProbeBuildFixture.CLEANUP_SENT_MARKER}"); await context.requestAsync(method, "cleanup", new AbortController().signal);`,
    `      mark("${ProbeBuildFixture.CLEANED_UP_MARKER}"); return new CliCommandResult(null, ""); };`,
    "    context.registerCommand(\"probe.tidy\", { handleAsync: (values, signal) => tidyAsync(\"probe.ping\", signal) });",
    "    context.registerCommand(\"probe.tidySlowly\", { handleAsync: (values, signal) => tidyAsync(\"probe.hang\", signal) });",
    "    context.registerCommand(\"probe.failWithCode\", {",
    "      handleAsync: async () => { throw new CliCommandException(\"ProbeBroke\", \"The probe's command broke.\", { why: \"asked\" }); }",
    "    });",
    "    context.registerCommand(\"probe.refuse\", { handleAsync: async () => { throw new UsageException(\"The probe refuses these arguments.\"); } });",
    "    context.registerCommand(\"probe.stayQuiet\", { handleAsync: async () => new CliCommandResult(null, \"\") });",
    "    context.registerCommand(\"probe.chat\", {",
    "      handleAsync: async (values, signal, console) => { console.writeLine(\"Hello.\");",
    "        const answers = []; for (const prompt of [\"Name? \", \"Again? \", \"Once more? \", \"Last? \", \"After? \"]) answers.push(await console.askAsync(prompt));",
    "        console.writeLine(`Bye, ${answers[0]}.`); return new CliCommandResult(answers, \"Done.\"); }",
    "    });",
    "    context.registerCommand(\"probe.ask\", {",
    `      handleAsync: async (values, signal, console) => { const asking = console.askAsync("Name? "); mark("${ProbeBuildFixture.ASK_WAITING_MARKER}");`,
    "        const answers = [await asking, await console.askAsync(\"Again? \")];",
    `        mark(answers.every(t => t === null) ? "${ProbeBuildFixture.ASK_ENDED_MARKER}" : "ask-answered"); return new CliCommandResult(answers, String(answers)); }`,
    "    });",
    "    context.registerCommand(\"probe.listen\", {",
    "      handleAsync: async (values, signal, console) => { const heard = []; const listening = console.onEvent(\"probe.replied\", t => heard.push(t));",
    "        console.onEvent(\"probe.replied\", t => heard.push(t.toUpperCase()));",
    "        await context.requestAsync(\"probe.reply\", \"first\", signal); listening[Symbol.dispose](); await context.requestAsync(\"probe.reply\", \"second\", signal);",
    "        return new CliCommandResult(heard, heard.join(\",\")); }",
    "    });",
    "    context.registerCommand(\"probe.listenBadly\", {",
    "      handleAsync: async (values, signal, console) => { console.onEvent(\"probe.replied\", () => { throw new Error(\"The probe's listener tripped.\"); });",
    "        await context.requestAsync(\"probe.reply\", \"first\", signal); return await new Promise(() => undefined); }",
    "    });",
    "  }",
    "}"
  ].join("\n");
  private static readonly SWITCHY_PART: string = [
    "export class RuntimePart {",
    "  migrations = [];",
    "  async activateAsync(context) {",
    "    context.registerMethod(\"switchy.turnOff\", {",
    "      handleAsync: async () => { setTimeout(() => context.settings.write(\"switchy.enabled\", false), 0); return null; }",
    "    });",
    "  }",
    "  async deactivateAsync() {}",
    "}"
  ].join("\n");
  private static readonly SWITCHY_CLI_PART: string = [
    "import { LoggingPart } from \"./logging-part.mjs\";",
    "export class CliPart extends LoggingPart {",
    "  constructor() { super(\"switchy\"); }",
    "  register(context) {",
    "    context.registerCommand(\"switchy.sleep\", {",
    "      handleAsync: async (values, signal) => { await context.requestAsync(\"switchy.turnOff\", null, signal); return await new Promise(() => undefined); }",
    "    });",
    "  }",
    "}"
  ].join("\n");
  private static readonly CLI_PARTS: Readonly<Record<string, string>> = {
    "needy": [
      "import { CliCommandResult } from \"@noldova/desktop.cli\";",
      "import { LoggingPart } from \"./logging-part.mjs\";",
      "export class CliPart extends LoggingPart {",
      "  constructor() { super(\"needy\"); }",
      "  register(context) {",
      "    context.registerCommand(\"needy.run\", {",
      "      handleAsync: async (values, signal) => new CliCommandResult(await context.requestAsync(\"probe.ping\", context.moduleId, signal), \"Needy ran.\")",
      "    });",
      "  }",
      "}"
    ].join("\n"),
    "hollow": "export const CliPart = {};",
    "nameless": "export class Part { async activateAsync() {} async deactivateAsync() {} }",
    "inert": "export class CliPart { async deactivateAsync() {} }",
    "lopsided": "export class CliPart { activateAsync = 1; async deactivateAsync() {} }",
    "unfinished": "export class CliPart { async activateAsync() {} }",
    "clumsy": [
      "import { LoggingPart } from \"./logging-part.mjs\";",
      "export class CliPart extends LoggingPart {",
      "  constructor() { super(\"clumsy\"); }",
      "  register(context) { context.registerCommand(\"clumsy.run\", { handleAsync: async () => null }); throw new Error(\"The clumsy part tripped.\"); }",
      "}"
    ].join("\n"),
    "stalled": [
      "import { LoggingPart, mark } from \"./logging-part.mjs\";",
      "export class CliPart extends LoggingPart {",
      "  constructor() { super(\"stalled\"); }",
      `  register() { mark("${ProbeBuildFixture.STALLED_MARKER}"); return new Promise(() => undefined); }`,
      "}"
    ].join("\n"),
    "sticky": [
      "import { CliCommandException, CliCommandResult } from \"@noldova/desktop.cli\";",
      "import { LoggingPart } from \"./logging-part.mjs\";",
      "export class CliPart extends LoggingPart {",
      "  constructor() { super(\"sticky\"); }",
      "  register(context) {",
      "    context.registerCommand(\"sticky.run\", { handleAsync: async () => new CliCommandResult(\"ran\", \"Sticky ran.\") });",
      "    context.registerCommand(\"sticky.fail\", { handleAsync: async () => { throw new CliCommandException(\"StickyBroke\", \"The sticky command broke.\"); } });",
      "  }",
      "  async deactivateAsync() { await super.deactivateAsync(); throw new Error(\"The sticky part would not let go.\"); }",
      "}"
    ].join("\n"),
    "greedy": "export class CliPart { async activateAsync(context) { context.registerCommand(\"greedy.extra\", {}); } async deactivateAsync() {} }",
    "doubled": [
      "export class CliPart {",
      "  async activateAsync(context) { context.registerCommand(\"doubled.run\", {}); context.registerCommand(\"doubled.run\", {}); }",
      "  async deactivateAsync() {}",
      "}"
    ].join("\n"),
    "halfway": "export class CliPart { deactivateAsync = 1; async activateAsync() {} }",
    "slow": [
      "import { existsSync } from \"node:fs\";",
      "import { LoggingPart, mark, waitForFileAsync } from \"./logging-part.mjs\";",
      "export class CliPart extends LoggingPart {",
      "  constructor() { super(\"slow\"); }",
      "  async register(context) {",
      `    mark("${ProbeBuildFixture.SLOW_MARKER}");`,
      `    await waitForFileAsync("${ProbeBuildFixture.SLOW_RELEASE}");`,
      "    context.registerCommand(\"slow.run\", { handleAsync: async () => { this.log(\"run\"); return null; } });",
      "  }",
      "  async deactivateAsync() {",
      "    await super.deactivateAsync();",
      `    if (existsSync(new URL("./${ProbeBuildFixture.SLOW_STICKS}", import.meta.url))) throw "The slow part would not let go.";`,
      "  }",
      "}"
    ].join("\n"),
    "tardy": [
      "import { LoggingPart } from \"./logging-part.mjs\";",
      "export class CliPart extends LoggingPart {",
      "  constructor() { super(\"tardy\"); }",
      "  register(context) { context.registerCommand(\"tardy.run\", { handleAsync: async () => null }); }",
      "}"
    ].join("\n"),
    "curious": [
      "import { CliCommandResult } from \"@noldova/desktop.cli\";",
      "import { LoggingPart } from \"./logging-part.mjs\";",
      "export class CliPart extends LoggingPart {",
      "  constructor() { super(\"curious\"); }",
      "  register(context) {",
      "    context.registerCommand(\"curious.run\", {",
      "      handleAsync: async (values, signal) => new CliCommandResult(await context.requestAsync(\"probe.ping\", context.moduleId, signal), \"Curious ran.\")",
      "    });",
      "  }",
      "}"
    ].join("\n"),
    "distant": [
      "import { LoggingPart } from \"./logging-part.mjs\";",
      "export class CliPart extends LoggingPart {",
      "  constructor() { super(\"distant\"); }",
      "  register(context) { context.registerCommand(\"distant.run\", { handleAsync: (values, signal) => context.requestAsync(\"probe.ping\", null, signal) }); }",
      "}"
    ].join("\n")
  };

  private readonly folder: string;
  private readonly modules: readonly Readonly<Record<string, unknown>>[];

  public readonly identity: BuildIdentity;
  public readonly entryPath: string;
  public readonly declarationsFile: string;

  private constructor(folder: string, modules: readonly Readonly<Record<string, unknown>>[], identity: BuildIdentity, entryPath: string, declarationsFile: string) {
    this.folder = folder;
    this.modules = modules;
    this.identity = identity;
    this.entryPath = entryPath;
    this.declarationsFile = declarationsFile;
  }

  public static async createAsync(productVersion: string, hasCliModules: boolean = false): Promise<ProbeBuildFixture> {
    const installed = path.resolve(path.dirname(RuntimeEntry.entryPath), "..");
    const builds = path.resolve(installed, "..", "..", "..", "_build", "cli-test-builds");
    await mkdir(builds, { recursive: true });
    const folder = await FolderCreation.createTemporaryAsync(`${productVersion}-`, builds);
    const copy = path.join(folder, "node_modules", "@noldova", "desktop.runtime");
    await ProbeBuildFixture.linkAsync(installed, copy);
    const identity = new BuildIdentity(productVersion, RuntimeBuild.identity.protocolVersion, `${RuntimeBuild.identity.fingerprint}-${productVersion}`);
    const probe = path.join(folder, "probe.mjs");
    await writeFile(probe, ProbeBuildFixture.PROBE_PART);
    const modules = path.join(folder, "_build", "modules");
    await mkdir(modules, { recursive: true });
    const product = { ...JsonReader.parse(await readFile(ProductInfo.file, "utf8")).toJson(), version: identity.productVersion, build: identity.fingerprint };
    await writeFile(path.join(folder, "_build", "product.json"), JSON.stringify(product));
    const declaration = {
      ...ProbeBuildFixture.declare("probe", "Probe", [], [], pathToFileURL(probe).href, null),
      contributes: { commands: ["probe.block", "probe.echo", "probe.fail", "probe.wait"], methods: ["probe.client", "probe.hang", "probe.ping", "probe.reply"], events: ["probe.noticed", "probe.replied"] }
    };
    const declarations = hasCliModules ? await ProbeBuildFixture.writeCliModulesAsync(folder, declaration) : [declaration];
    const declarationsFile = path.join(modules, "declarations.json");
    await writeFile(declarationsFile, JSON.stringify({ formatVersion: 2, modules: declarations }));
    return new ProbeBuildFixture(folder, declarations, identity, path.join(copy, "services", "runtime-entry.js"), declarationsFile);
  }

  public static markerPath(dataDirectory: string): string {
    return path.join(new DataDirectory(dataDirectory).locateModuleFolder("probe"), ProbeBuildFixture.WAITING_MARKER);
  }

  public static async deafenAsync(dataDirectory: string, method: string): Promise<void> {
    const file = path.join(new DataDirectory(dataDirectory).locateModuleFolder("probe"), ProbeBuildFixture.DEAF_MARKER);
    await ProbeBuildFixture.writeWholeAsync(file, method);
  }

  public static heldPath(dataDirectory: string): string {
    return path.join(new DataDirectory(dataDirectory).locateModuleFolder("probe"), ProbeBuildFixture.HELD_MARKER);
  }

  public static releasePath(dataDirectory: string): string {
    return path.join(new DataDirectory(dataDirectory).locateModuleFolder("probe"), ProbeBuildFixture.RELEASE_MARKER);
  }

  public static async markAsync(file: string): Promise<void> {
    await ProbeBuildFixture.writeWholeAsync(file, ProbeBuildFixture.MARK);
  }

  public static async waitUntilWaitingAsync(marker: string): Promise<void> {
    const isMarked = async (): Promise<boolean> => existsSync(marker) && await readFile(marker, "utf8") === ProbeBuildFixture.MARK;
    Assert.isTrue(await WaitFixture.untilAsync(isMarked, ProbeBuildFixture.WAIT_LIMIT),
      `The probe's command did not start waiting within ${ProbeBuildFixture.WAIT_LIMIT} ms: it did not write ${marker}.`);
  }

  public static command(
    name: string,
    commandArguments: readonly Readonly<Record<string, unknown>>[] = [],
    options: readonly Readonly<Record<string, unknown>>[] = [],
    description: string | null = null,
    examples: readonly Readonly<Record<string, unknown>>[] = []): Readonly<Record<string, unknown>> {
    return { name, summary: `Runs ${name}.`, description, arguments: commandArguments, options, examples };
  }

  public static declare(
    id: string,
    displayName: string,
    dependencies: readonly string[],
    cliCommands: readonly Readonly<Record<string, unknown>>[],
    runtimePackage: string | null = null,
    cliPackage: string | null = null): Readonly<Record<string, unknown>> {
    return {
      id,
      version: "0.0.1",
      displayName,
      description: `${displayName} answers the command line tests.`,
      dependencies: Object.fromEntries(dependencies.map(t => [t, "0.0.1"])),
      runtimePackage,
      cliPackage,
      contributes: { cliCommands: cliCommands.map(t => t["name"]) },
      settings: [],
      cliCommands
    };
  }

  public locate(file: string): string {
    return path.join(this.folder, file);
  }

  public async addSwitchedModulesAsync(): Promise<void> {
    await writeFile(this.locate("switchy.mjs"), ProbeBuildFixture.SWITCHY_PART);
    await writeFile(this.locate("switchy-cli.mjs"), ProbeBuildFixture.SWITCHY_CLI_PART);
    const switched = (id: string, isOn: boolean, contributes: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> => ({
      contributes: { ...contributes, settings: [`${id}.enabled`] },
      switchSetting: `${id}.enabled`,
      settings: [new SettingDefinition(QualifiedName.parse(`${id}.enabled`), id, `Turns ${id} on.`, SettingType.boolean(), isOn, SettingLocality.Shared, [], id, id).toJson()]
    });
    const sleep = ProbeBuildFixture.command("switchy.sleep");
    const modules = [
      ...this.modules,
      {
        ...ProbeBuildFixture.declare("switchy", "Switchy", [], [sleep], pathToFileURL(this.locate("switchy.mjs")).href, pathToFileURL(this.locate("switchy-cli.mjs")).href),
        ...switched("switchy", true, { cliCommands: [sleep["name"]], methods: ["switchy.turnOff"] })
      },
      { ...ProbeBuildFixture.declare("dormant", "Dormant", [], [ProbeBuildFixture.command("dormant.run")]), ...switched("dormant", false, { cliCommands: ["dormant.run"] }) },
      ProbeBuildFixture.declare("drowsy", "Drowsy", ["dormant"], [ProbeBuildFixture.command("drowsy.run")])
    ];
    await writeFile(this.declarationsFile, JSON.stringify({ formatVersion: 2, modules }));
  }

  public async readPartsLogAsync(): Promise<string> {
    const log = this.locate(ProbeBuildFixture.PARTS_LOG);
    return existsSync(log) ? await readFile(log, "utf8") : String.empty;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await rm(this.folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 25 });
  }

  private static async writeWholeAsync(file: string, text: string): Promise<void> {
    const part = `${file}.part`;
    await writeFile(part, text);
    for (let attempt = 1; ; attempt++) {
      try {
        await rename(part, file);
        return;
      }
      catch (error) {
        if (attempt >= ProbeBuildFixture.RENAME_ATTEMPTS || !ProbeBuildFixture.isLocked(error))
          throw error;
      }
      await delay(ProbeBuildFixture.RENAME_PAUSE);
    }
  }

  private static isLocked(error: unknown): boolean {
    return error instanceof Error && "code" in error && ProbeBuildFixture.LOCKED_CODES.includes(String(error.code));
  }

  private static async linkAsync(from: string, to: string): Promise<void> {
    await mkdir(to, { recursive: true });
    await Promise.all((await readdir(from, { withFileTypes: true })).map(t => t.isDirectory()
      ? ProbeBuildFixture.linkAsync(path.join(from, t.name), path.join(to, t.name))
      : link(path.join(from, t.name), path.join(to, t.name))));
  }

  private static async writeCliModulesAsync(folder: string, probe: Readonly<Record<string, unknown>>): Promise<readonly Readonly<Record<string, unknown>>[]> {
    await writeFile(path.join(folder, "logging-part.mjs"), ProbeBuildFixture.LOGGING_PART);
    await writeFile(path.join(folder, "probe-cli.mjs"), ProbeBuildFixture.PROBE_CLI_PART);
    for (const [id, source] of Object.entries(ProbeBuildFixture.CLI_PARTS))
      await writeFile(path.join(folder, `${id}-cli.mjs`), source);
    const cliPackage = (id: string): string => pathToFileURL(path.join(folder, `${id}-cli.mjs`)).href;
    const text = { name: "text", description: "The text.", required: true, variadic: false };
    const more = { name: "moreText", description: "More text.", required: false, variadic: true };
    const option = (name: string, type: string, required: boolean = false, repeated: boolean = false, fallback: unknown = null): Readonly<Record<string, unknown>> =>
      ({ name, description: `The ${name}.`, type, required, repeated, default: fallback });
    const echo = ProbeBuildFixture.command("probe.echoValues", [text, more], [
      option("times", "Number", false, false, 1),
      option("loud", "Boolean"),
      option("tag", "Text", false, true),
      option("level", "Number", true),
      option("prefix", "Text", false, false, "Probe"),
      option("note", "Text")
    ], "Echoes the values it was given.", [{ arguments: "hello --level 2", description: "Echoes hello." }, { arguments: String.empty, description: "Fails for want of a level." }]);
    const plain = (name: string): Readonly<Record<string, unknown>> => ProbeBuildFixture.command(name);
    const probeCommands = [
      echo,
      ProbeBuildFixture.command("probe.callRuntime", [text]),
      ...[
        "probe.callMissing", "probe.callMalformed", "probe.callOther", "probe.useSecrets", "probe.throwPlain", "probe.callLater", "probe.waitForever", "probe.tidy", "probe.tidySlowly", "probe.failWithCode", "probe.refuse", "probe.stayQuiet",
        "probe.chat", "probe.ask", "probe.listen", "probe.listenBadly",
        "probe.unregistered"
      ].map(plain)
    ];
    return [
      { ...probe, cliPackage: cliPackage("probe"), contributes: { ...JsonReader.fromValue(probe).readObject("contributes").toJson(), cliCommands: probeCommands.map(t => t["name"]) }, cliCommands: probeCommands },
      ProbeBuildFixture.declare("needy", "Needy", ["probe"], [plain("needy.run")], null, cliPackage("needy")),
      ProbeBuildFixture.declare("quiet", "Quiet", [], [], null, null),
      ...["hollow", "clumsy", "greedy", "doubled", "halfway", "nameless", "inert", "lopsided", "unfinished", "stalled"]
        .map(t => ProbeBuildFixture.declare(t, t, [], [plain(`${t}.run`)], null, cliPackage(t))),
      ProbeBuildFixture.declare("sticky", "Sticky", ["probe"], [plain("sticky.run"), plain("sticky.fail")], null, cliPackage("sticky")),
      ProbeBuildFixture.declare("distant", "Distant", ["needy"], [plain("distant.run")], null, cliPackage("distant")),
      { ...ProbeBuildFixture.declare("curious", "Curious", [], [plain("curious.run")], null, cliPackage("curious")), optionalDependencies: { probe: "0.0.1", clumsy: "0.0.1", weather: "0.0.1" } },
      ProbeBuildFixture.declare("slow", "Slow", [], [plain("slow.run")], null, cliPackage("slow")),
      ProbeBuildFixture.declare("tardy", "Tardy", ["slow"], [plain("tardy.run")], null, cliPackage("tardy")),
      ProbeBuildFixture.declare("absent", "Absent", [], [plain("absent.run")], null, pathToFileURL(path.join(folder, "absent-cli.mjs")).href),
      ProbeBuildFixture.declare("failing", "Failing", [], [plain("failing.run")], pathToFileURL(path.join(folder, "missing-runtime.mjs")).href, null),
      ProbeBuildFixture.declare("blocked", "Blocked", ["failing"], [plain("blocked.run")], null, null)
    ];
  }
}
