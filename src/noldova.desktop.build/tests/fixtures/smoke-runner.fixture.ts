/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { ProcessResult } from "../../src/models/processes/process-result.js";
import { ProcessRunner } from "../../src/services/processes/process-runner.js";
import { FolderFixture } from "./folder.fixture.js";
import { SmokeProcessFixture } from "./smoke-process.fixture.js";

export class SmokeRunnerFixture extends ProcessRunner {
  public static readonly MAIN: number = 4141;
  public static readonly RUNTIME: number = 4242;
  public static readonly HELD: number = 4343;
  public static readonly PATH: string = "C:\\Tools";
  public static readonly PRODUCT_NAME: string = "Sample App";
  public static readonly FILE_NAME: string = "SampleApp";
  public static readonly SLUG: string = "sample-app";

  private static readonly SENTINEL: string = "dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX";
  private static readonly PICKLE_LENGTH: number = 4;
  private static readonly PICKLE_PREFIX: number = 8;
  private static readonly MACH_HEADER: readonly number[] = [0xcf, 0xfa, 0xed, 0xfe, 0x07, 0x00, 0x00, 0x01];

  private program: string = String.empty;

  public readonly captured: string[] = [];
  public readonly environments: NodeJS.ProcessEnv[] = [];
  public readonly started: string[] = [];
  public readonly killed: number[] = [];
  public readonly checked: number[] = [];
  public readonly running: Set<number> = new Set<number>();
  public answer: (name: string, commandArguments: readonly string[], environment: NodeJS.ProcessEnv | undefined) => ProcessResult | null = () => null;
  public main: SmokeProcessFixture | null = null;
  public held: SmokeProcessFixture | null = null;
  public reinstallEndsApp: boolean = true;
  public isElevated: boolean = false;
  public data: string | null = null;
  public dataLog: string | null = null;
  public userPath: string | null = SmokeRunnerFixture.PATH;
  public version: string | null = "1.2.3";
  public publisher: string | null = null;
  public window: unknown = { title: SmokeRunnerFixture.PRODUCT_NAME, isVisible: true, isPainted: true };
  public modules: readonly unknown[] = [];
  public quitOutcome: string = "Quit";
  public isRuntimeUp: boolean = false;
  public startsRuntime: boolean = true;
  public writesProcessId: boolean = true;
  public mainExitCode: number | null = null;
  public quitExitCode: number | null = 0;
  public runtimeEndsWithMain: boolean = true;
  public killStopsRuntime: boolean = true;
  public runningFailure: Error | null = null;
  public isCookieEncrypted: boolean = false;
  public hasFuseWire: boolean = true;
  public addsToPath: boolean = true;
  public uninstallKeepsPath: boolean = false;
  public discoveryIsFolder: boolean = false;
  public debianFolder: string = String.empty;
  public heldUninstall: string = "2 29000";
  public shortcut: string | null = null;
  public closeAnswer: string = "True";
  public restoresShortcut: boolean = true;
  public endsWithWindow: boolean = false;
  public windowExitCode: number = 0;
  public uninstallKeepsShortcut: boolean = false;
  public updateTakesOthers: boolean = false;
  public installFolder: string | null = null;

  public static createArchive(product: string): Buffer {
    const content = Buffer.from(product);
    const json = Buffer.from(JSON.stringify({ files: { _build: { files: { "product.json": { size: content.length, offset: "0" } } } } }));
    const pickle = Buffer.alloc(SmokeRunnerFixture.PICKLE_PREFIX + json.length);
    pickle.writeUInt32LE(SmokeRunnerFixture.PICKLE_LENGTH + json.length, 0);
    pickle.writeUInt32LE(json.length, SmokeRunnerFixture.PICKLE_LENGTH);
    json.copy(pickle, SmokeRunnerFixture.PICKLE_PREFIX);
    const sizes = Buffer.alloc(SmokeRunnerFixture.PICKLE_PREFIX);
    sizes.writeUInt32LE(SmokeRunnerFixture.PICKLE_LENGTH, 0);
    sizes.writeUInt32LE(pickle.length, SmokeRunnerFixture.PICKLE_LENGTH);
    return Buffer.concat([sizes, pickle, content]);
  }

  public override async captureAsync(command: string, commandArguments: readonly string[], directory: string, _timeout: number, environment?: NodeJS.ProcessEnv):
    Promise<ProcessResult> {
    const name = path.basename(command);
    this.captured.push([name, ...commandArguments].join(" "));
    if (!Object.isUndefined(environment))
      this.environments.push(environment);
    const scripted = this.answer(name, commandArguments, environment);
    if (!Object.isNull(scripted))
      return scripted;
    if (commandArguments.some(t => t === "status" || t.includes(" status ")))
      return this.answerStatus();
    if (commandArguments.includes("quit"))
      return this.quit();
    if (name === "reg.exe")
      return this.answerRegistry(commandArguments);
    if (!Object.isUndefined(environment?.["NOLDOVA_DESKTOP_HELD_PROGRAM"]))
      return SmokeRunnerFixture.succeed(this.heldUninstall);
    if (!Object.isUndefined(environment?.["NOLDOVA_DESKTOP_MAIN_PROCESS"]))
      return this.closeWindowAsync();
    if (!Object.isUndefined(environment?.["NOLDOVA_DESKTOP_SHORTCUT_HELD"])) {
      await this.installWindowsAsync(environment, []);
      return SmokeRunnerFixture.succeed(String.empty);
    }
    const removed = environment?.["NOLDOVA_DESKTOP_SHORTCUT_REMOVED"];
    if (!Object.isUndefined(removed)) {
      const isExpected = (await readFile(removed, "utf8")).toUpperCase() === environment?.["NOLDOVA_DESKTOP_SHORTCUT_EXPECTED"]?.toUpperCase();
      if (isExpected)
        await rm(removed);
      return SmokeRunnerFixture.succeed(isExpected ? "removed\r\n" : String.empty);
    }
    if (!Object.isUndefined(environment?.["NOLDOVA_DESKTOP_SHORTCUT"]))
      return SmokeRunnerFixture.succeed(`${await readFile(environment["NOLDOVA_DESKTOP_SHORTCUT"], "utf8")}\r\n`);
    if (!Object.isUndefined(environment?.["NOLDOVA_DESKTOP_SHORTCUT_CREATED"])) {
      await writeFile(environment["NOLDOVA_DESKTOP_SHORTCUT_CREATED"], String(environment["NOLDOVA_DESKTOP_SHORTCUT_TARGET"]));
      return SmokeRunnerFixture.succeed(String.empty);
    }
    if (!Object.isUndefined(environment?.["NOLDOVA_DESKTOP_UNINSTALL_FOLDER"])) {
      await this.uninstallWindowsAsync([`_?=${environment["NOLDOVA_DESKTOP_UNINSTALL_FOLDER"]}`]);
      await rm(environment["NOLDOVA_DESKTOP_UNINSTALL_FOLDER"], { recursive: true });
      await rmdir(path.dirname(environment["NOLDOVA_DESKTOP_UNINSTALL_FOLDER"]));
      return SmokeRunnerFixture.succeed(String.empty);
    }
    if (name === "dpkg-deb" && commandArguments.at(-1) === "Description")
      return SmokeRunnerFixture.succeed("Keeps samples\n Keeps samples\n");
    if (name === "dpkg-deb" && commandArguments.at(-1) === "License")
      return SmokeRunnerFixture.succeed("MIT\n");
    if (name === "dpkg-deb" && commandArguments.at(-1) === "Recommends")
      return SmokeRunnerFixture.succeed("libappindicator3-1, pkexec | policykit-1\n");
    if (name === "dpkg-deb")
      return SmokeRunnerFixture.succeed(`${SmokeRunnerFixture.SLUG}\n`);
    if (name === "readlink")
      return SmokeRunnerFixture.succeed(`${path.posix.join(this.debianFolder, "resources", "bin", SmokeRunnerFixture.SLUG)}\n`);
    if (name === "stat")
      return SmokeRunnerFixture.succeed("0:755\n");
    if (name === "grep" && commandArguments.at(-1)?.endsWith(".desktop") === true)
      return new ProcessResult(1, String.empty, String.empty);
    if (name === "sudo" && commandArguments.includes("apt-get") && commandArguments.includes("install")) {
      const program = path.posix.join(this.debianFolder, SmokeRunnerFixture.SLUG);
      await this.writeAppAsync(program, path.posix.join(this.debianFolder, "resources"), program);
    }
    else if (name === "sudo" && commandArguments.includes("apt-get") && commandArguments.includes("remove"))
      await rm(this.debianFolder, { recursive: true, force: true });
    if (name === `${SmokeRunnerFixture.FILE_NAME}-1.2.3-windows-x64.exe`) {
      this.endApp();
      await this.installWindowsAsync(environment ?? {}, commandArguments);
    }
    else if (name.startsWith("Uninstall "))
      await this.uninstallWindowsAsync(commandArguments, environment);
    else if (name === `${SmokeRunnerFixture.FILE_NAME}-1.2.3-linux-x64.AppImage`)
      await this.extractAppImageAsync(directory);
    else if (name === "ditto")
      await this.copyBundleAsync(String(commandArguments[1]));
    return SmokeRunnerFixture.succeed(String.empty);
  }

  public override async startAsync(command: string, commandArguments: readonly string[], _directory: string, log: string): Promise<SmokeProcessFixture> {
    this.started.push([path.basename(command), ...commandArguments].join(" "));
    if (path.basename(path.dirname(command)) === "smoke-held") {
      this.held = new SmokeProcessFixture(SmokeRunnerFixture.HELD, null, () => undefined);
      return this.held;
    }
    await writeFile(log, "main started\n");
    const option = "--data-dir=";
    const requested = commandArguments.find(t => t.startsWith(option))?.slice(option.length) ?? String.empty;
    const data = this.isElevated ? `${requested}-elevated` : requested;
    this.data = data;
    if (!Object.isNull(this.dataLog)) {
      await mkdir(path.join(data, "logs"), { recursive: true });
      await writeFile(path.join(data, "logs", "main.log"), this.dataLog);
    }
    await mkdir(path.join(data, "discovery"), { recursive: true });
    await writeFile(path.join(data, "discovery", "runtime.json"), JSON.stringify(this.writesProcessId ? { processId: SmokeRunnerFixture.RUNTIME } : {}));
    this.isRuntimeUp = this.startsRuntime;
    if (Object.isNull(this.mainExitCode) || !this.runtimeEndsWithMain)
      this.running.add(SmokeRunnerFixture.RUNTIME);
    this.main = new SmokeProcessFixture(SmokeRunnerFixture.MAIN, this.mainExitCode, () => this.endMain());
    return this.main;
  }

  public override isRunning(processId: number): boolean {
    this.checked.push(processId);
    if (!Object.isNull(this.runningFailure))
      throw this.runningFailure;
    return this.running.has(processId);
  }

  public override kill(processId: number): void {
    this.killed.push(processId);
    if (this.killStopsRuntime)
      this.running.delete(processId);
  }

  private static succeed(output: string): ProcessResult {
    return new ProcessResult(0, output, String.empty);
  }

  private static async readShortcutAsync(shortcut: string): Promise<string> {
    return existsSync(shortcut) ? readFile(shortcut, "utf8") : String.empty;
  }

  private static createProgram(isEncrypted: boolean, hasWire: boolean): Buffer {
    const state = isEncrypted ? 0x31 : 0x30;
    return Buffer.concat([Buffer.from("electron-program-"), ...(hasWire ? [Buffer.from(SmokeRunnerFixture.SENTINEL), Buffer.from([1, 2, 0x31, state])] : [])]);
  }

  private endApp(): void {
    if (!this.reinstallEndsApp)
      return;
    for (const started of [this.main, this.held])
      if (!Object.isNull(started) && !started.hasExited)
        started.signal("SIGKILL");
  }

  private async closeWindowAsync(): Promise<ProcessResult> {
    if (this.endsWithWindow)
      this.main?.exit(this.windowExitCode);
    else if (this.restoresShortcut && !Object.isNull(this.shortcut))
      await writeFile(this.shortcut, this.program);
    return SmokeRunnerFixture.succeed(`${this.closeAnswer}\r\n`);
  }

  private endMain(): void {
    if (!this.runtimeEndsWithMain)
      return;
    this.running.delete(SmokeRunnerFixture.RUNTIME);
    this.isRuntimeUp = false;
  }

  private answerStatus(): ProcessResult {
    if (!this.isRuntimeUp)
      return new ProcessResult(3, String.empty, "No runtime is running.");
    return SmokeRunnerFixture.succeed(JSON.stringify({
      ...(Object.isNull(this.version) ? {} : { build: { productVersion: this.version } }),
      dataDirectory: this.data,
      modules: this.modules,
      window: this.window
    }));
  }

  private quit(): ProcessResult {
    if (!Object.isNull(this.quitExitCode))
      this.main?.exit(this.quitExitCode);
    return SmokeRunnerFixture.succeed(JSON.stringify({ outcome: this.quitOutcome }));
  }

  private answerRegistry(commandArguments: readonly string[]): ProcessResult {
    const [action] = commandArguments;
    if (action === "add")
      this.userPath = String(commandArguments[commandArguments.indexOf("/d") + 1]);
    if (action === "delete")
      this.userPath = null;
    if (action !== "query")
      return SmokeRunnerFixture.succeed(String.empty);
    return Object.isNull(this.userPath)
      ? new ProcessResult(1, String.empty, "ERROR: The system was unable to find the specified registry key or value.")
      : SmokeRunnerFixture.succeed(`\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_SZ    ${this.userPath}\r\n\r\n`);
  }

  private async writeAppAsync(program: string, resources: string, fuseBinary: string): Promise<void> {
    await FolderFixture.ensureAsync(path.dirname(program));
    await FolderFixture.ensureAsync(path.dirname(fuseBinary));
    await mkdir(resources, { recursive: true });
    await writeFile(fuseBinary, SmokeRunnerFixture.createProgram(this.isCookieEncrypted, this.hasFuseWire));
    if (program !== fuseBinary)
      await writeFile(program, Buffer.from(SmokeRunnerFixture.MACH_HEADER));
    await mkdir(path.join(resources, "licenses"), { recursive: true });
    for (const name of ["LICENSE.electron.txt", "LICENSES.chromium.html"])
      await writeFile(path.join(resources, "licenses", name), "license");
    await writeFile(path.join(resources, "app.asar"), SmokeRunnerFixture.createArchive(JSON.stringify({ windowsPublisher: this.publisher })));
  }

  private locateWindowsFolder(environment: NodeJS.ProcessEnv): string {
    const programs = path.join(environment["LOCALAPPDATA"] ?? String.empty, "Programs");
    return Object.isNull(this.installFolder) ? path.join(programs, SmokeRunnerFixture.SLUG) : path.join(programs, this.installFolder, SmokeRunnerFixture.PRODUCT_NAME);
  }

  private async installWindowsAsync(environment: NodeJS.ProcessEnv, commandArguments: readonly string[]): Promise<void> {
    const option = "/D=";
    const placed = commandArguments.find(t => t.startsWith(option))?.slice(option.length);
    const folder = placed ?? this.locateWindowsFolder(environment);
    const programs = path.join(environment["APPDATA"] ?? String.empty, "Microsoft", "Windows", "Start Menu", "Programs");
    const old = path.join(environment["LOCALAPPDATA"] ?? String.empty, "Programs", SmokeRunnerFixture.SLUG);
    if (Object.isUndefined(placed) && !Object.isNull(this.installFolder)) {
      await rm(old, { recursive: true, force: true });
      this.userPath = (this.userPath ?? String.empty).split(";").filter(t => t !== path.join(old, "bin")).join(";");
    }
    const program = path.join(folder, `${SmokeRunnerFixture.PRODUCT_NAME}.exe`);
    await this.writeAppAsync(program, path.join(folder, "resources"), program);
    await mkdir(path.join(folder, "bin"), { recursive: true });
    await writeFile(path.join(folder, "bin", `${SmokeRunnerFixture.SLUG}.cmd`), "@echo off\n");
    await writeFile(path.join(folder, "ffmpeg.dll"), "library");
    await writeFile(path.join(folder, `Uninstall ${SmokeRunnerFixture.PRODUCT_NAME}.exe`), "uninstaller");
    this.program = program;
    this.shortcut = path.join(programs, `${SmokeRunnerFixture.PRODUCT_NAME}.lnk`);
    await FolderFixture.ensureAsync(programs);
    await this.placeShortcutAsync(this.shortcut, [program, path.join(old, path.basename(program))],
      environment["NOLDOVA_DESKTOP_SHORTCUT_HELD"] === this.shortcut);
    const entry = path.join(folder, "bin");
    const entries = (this.userPath ?? String.empty).split(";").filter(t => t.length > 0);
    if (this.addsToPath && !entries.includes(entry))
      this.userPath = [...entries, entry].join(";");
  }

  private async placeShortcutAsync(shortcut: string, own: readonly string[], isHeld: boolean): Promise<void> {
    const target = await SmokeRunnerFixture.readShortcutAsync(shortcut);
    if (this.updateTakesOthers || !isHeld && (target.length === 0 || own.includes(target)))
      await writeFile(shortcut, this.program);
    if (Object.isNull(this.installFolder) || await SmokeRunnerFixture.readShortcutAsync(shortcut) !== this.program)
      return;
    const menu = path.join(path.dirname(shortcut), this.installFolder);
    const earlier = path.join(menu, path.basename(shortcut));
    if (own.includes(await SmokeRunnerFixture.readShortcutAsync(earlier)))
      await rm(earlier);
    if (existsSync(menu) && (await readdir(menu)).length === 0)
      await rmdir(menu);
  }

  private async uninstallWindowsAsync(commandArguments: readonly string[], environment?: NodeJS.ProcessEnv): Promise<void> {
    const option = "_?=";
    const folder = commandArguments.find(t => t.startsWith(option))?.slice(option.length) ?? String.empty;
    for (const name of await readdir(folder))
      if (!name.startsWith("Uninstall "))
        await rm(path.join(folder, name), { recursive: true, force: true });
    const roaming = environment?.["APPDATA"];
    const shortcut = Object.isUndefined(roaming) ? this.shortcut : path.join(roaming, "Microsoft", "Windows", "Start Menu", "Programs", `${SmokeRunnerFixture.PRODUCT_NAME}.lnk`);
    const program = path.join(folder, `${SmokeRunnerFixture.PRODUCT_NAME}.exe`);
    if (!Object.isNull(shortcut) && !this.uninstallKeepsShortcut && await SmokeRunnerFixture.readShortcutAsync(shortcut) === program)
      await rm(shortcut);
    if (!this.uninstallKeepsPath)
      this.userPath = (this.userPath ?? String.empty).split(";").filter(t => t !== path.join(folder, "bin")).join(";");
  }

  private async extractAppImageAsync(folder: string): Promise<void> {
    const extracted = path.join(folder, "squashfs-root");
    const program = path.join(extracted, SmokeRunnerFixture.SLUG);
    await this.writeAppAsync(program, path.join(extracted, "resources"), program);
    if (this.discoveryIsFolder)
      await mkdir(path.join(folder, "data", "discovery", "runtime.json"), { recursive: true });
  }

  private async copyBundleAsync(application: string): Promise<void> {
    const contents = path.join(application, "Contents");
    const folder = path.join(contents, "Resources", "app.asar.unpacked", "node_modules", "@noldova", "desktop.runtime", "native", "darwin-x64");
    await mkdir(folder, { recursive: true });
    const helper = Buffer.alloc(64);
    helper.set(SmokeRunnerFixture.MACH_HEADER);
    helper.writeUInt32LE(2, 12);
    await writeFile(path.join(folder, "terminal-start"), helper, { mode: 0o755 });
    await this.writeAppAsync(path.join(contents, "MacOS", SmokeRunnerFixture.PRODUCT_NAME), path.join(contents, "Resources"),
      path.join(contents, "Frameworks", "Electron Framework.framework", "Electron Framework"));
  }
}
