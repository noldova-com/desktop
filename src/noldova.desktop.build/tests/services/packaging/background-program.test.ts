/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";
import { text } from "node:stream/consumers";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, Category, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { PackageTarget } from "../../../src/models/packaging/package-target.js";
import { ProcessResult } from "../../../src/models/processes/process-result.js";
import { BackgroundProgram } from "../../../src/services/packaging/background-program.js";
import { ProgramGate } from "../../../src/services/packaging/program-gate.js";
import { ProcessRunner } from "../../../src/services/processes/process-runner.js";
import { RecordingRunnerFixture } from "../../fixtures/recording-runner.fixture.js";
import { TemporaryFolderFixture } from "../../fixtures/temporary-folder.fixture.js";

@TestClass
@Category("Packaging")
export class BackgroundProgramTests {
  private static readonly LIMIT: number = 30_000;
  private static readonly PART: string = "node_modules/sample/part.node";
  private static readonly SCRIPT: string = "import { createRequire } from \"node:module\";\nimport { answer } from \"sample\";\nconst [load] = process.argv.slice(2);\nprocess.on(\"uncaughtException\", () => {\n  process.exitCode = 9;\n});\nif (load !== undefined)\n  await import(load);\n"
    + "let byPath = \"absent\";\ntry {\n  byPath = createRequire(import.meta.url)(\"only-by-path\");\n}\ncatch {\n}\n"
    + "console.log(JSON.stringify({ answer, byPath, arguments: process.argv.slice(2), options: process.execArgv, isInspected: process.getBuiltinModule(\"node:inspector\").url() !== undefined }));\n";

  @TestMethod
  public async buildsAProgramThatRunsOnlyItsOwnFilesAsync(): Promise<void> {
    await using folder = await BackgroundProgramTests.createAsync();
    const program = BackgroundProgramTests.open(folder.path, process.platform, new ProcessRunner());
    const outside = path.join(folder.path, "resources", "app.asar.unpacked", BackgroundProgramTests.PART);
    const other = path.join(folder.path, "other.mjs");
    await writeFile(other, "console.log(\"outside code ran\");\n");
    await mkdir(path.dirname(outside), { recursive: true });
    await mkdir(path.join(folder.path, "only-by-path"));
    await writeFile(path.join(folder.path, "only-by-path", "index.js"), "module.exports = \"found\";\n");
    await cp(path.join(folder.path, "stage", BackgroundProgramTests.PART), outside);

    const output = new PassThrough();
    await program.buildAsync(path.join(folder.path, "stage"), [BackgroundProgramTests.PART], output);
    output.end();
    const plain = await BackgroundProgramTests.runAsync(program.file, ["command-line"]);
    const controlled = await BackgroundProgramTests.runAsync(program.file, ["command-line"], { NODE_OPTIONS: `--import=${JSON.stringify(other)} --inspect=127.0.0.1:0`, NODE_PATH: folder.path });
    const control = await BackgroundProgramTests.runAsync(process.execPath, ["-p", "require(\"only-by-path\")"], { NODE_PATH: folder.path });
    const refused = [];
    for (const programArguments of [["-e", "console.log(1)"], ["--inspect=127.0.0.1:0", "command-line"], ["--node-options=--inspect=127.0.0.1:0", "command-line"], [other]])
      refused.push(await BackgroundProgramTests.runAsync(program.file, programArguments));
    const loading = await BackgroundProgramTests.runAsync(program.file, ["command-line", new URL(`file://${other.startsWith("/") ? String.empty : "/"}${other.split(path.sep).join("/")}`).href]);
    await writeFile(outside, "other");
    const changed = await BackgroundProgramTests.runAsync(program.file, ["command-line"]);

    const expected = JSON.stringify({ answer: 42, byPath: "absent", arguments: [], options: ["--no-warnings", "--disable-sigusr1"], isInspected: false });
    Assert.areEqual(`0 ${expected}`, `${String(plain.exitCode)} ${plain.text.trim()}`);
    Assert.areEqual("0 found", `${String(control.exitCode)} ${control.text.trim()}`);
    Assert.areEqual(`0 ${expected}`, `${String(controlled.exitCode)} ${controlled.text.trim()}`);
    Assert.areEqual([ProgramGate.REFUSED, ProgramGate.REFUSED, ProgramGate.REFUSED, ProgramGate.REFUSED].join(), refused.map(t => t.exitCode).join(), refused.map(t => t.text).join("\n"));
    Assert.areEqual(1, loading.exitCode, loading.text);
    Assert.isTrue(loading.text.includes("is no file of this program."), loading.text);
    Assert.isFalse(loading.text.includes("outside code ran"), loading.text);
    Assert.areEqual(ProgramGate.REFUSED, changed.exitCode, changed.text);
    Assert.isTrue(changed.text.trim().endsWith("is not the file this program was built with."), changed.text);
    Assert.isTrue(/^Built the background program sample-background(?:\.exe)?, \d+ bytes, from Node\.js v[\d.]+ with SHA-256 [0-9a-f]{64}: 5 files inside, 1 of them checked outside\.\n$/u.test(await text(output)));
  }

  @TestMethod
  public async signsAMacProgramAndNamesAWindowsOneAsync(): Promise<void> {
    await using folder = await BackgroundProgramTests.createAsync();
    const calls: string[] = [];
    for (const platform of ["darwin", "win32", "linux"]) {
      const file = BackgroundProgramTests.open(folder.path, platform, new ProcessRunner()).file;
      const runner = new RecordingRunnerFixture(undefined, () => writeFile(file, "program"));
      await BackgroundProgramTests.open(folder.path, platform, runner).buildAsync(path.join(folder.path, "stage"), [], new PassThrough());
      calls.push(`${path.basename(file)} ${runner.calls.map(t => t.slice(0, -2).map(u => path.basename(u)).join(" ")).join("; ")}`);
    }
    const settings = JsonReader.parse(await readFile(path.join(folder.path, "resources", "background", "program.json"), "utf8"));
    const build = `${path.basename(process.execPath)} --build-sea program.json`;

    Assert.areEqual([`sample-background ${build}; codesign --force --sign - sample-background`, `sample-background.exe ${build}`, `sample-background ${build}`].join("|"), calls.join("|"));
    Assert.areEqual("none", settings.readString("execArgvExtension"));
    Assert.isTrue(settings.readBoolean("useVfs"));
  }

  @TestMethod
  public refusesATargetOfAnotherArchitectureThanItsNode(): void {
    for (const platform of ["linux", "win32"]) {
      BackgroundProgram.requireArchitecture(PackageTarget.fromProcess(platform, "arm64"), "arm64");
      const failure = Assert.throws(() => BackgroundProgram.requireArchitecture(PackageTarget.fromProcess(platform, "arm64"), "x64"), BuildException);
      Assert.isTrue(failure.message.endsWith("a package for arm64 needs Node.js for arm64, not for x64."), failure.message);
    }
  }

  @TestMethod
  public async failsWhenNodeMakesNoProgramAsync(): Promise<void> {
    await using folder = await BackgroundProgramTests.createAsync();
    const silent = BackgroundProgramTests.open(folder.path, "linux", new RecordingRunnerFixture());
    const failing = BackgroundProgramTests.open(folder.path, "linux", new RecordingRunnerFixture(new ProcessResult(1, String.empty, "no space left")));

    const missing = await Assert.throwsAsync(() => silent.buildAsync(path.join(folder.path, "stage"), [], new PassThrough()), BuildException);
    const failed = await Assert.throwsAsync(() => failing.buildAsync(path.join(folder.path, "stage"), [], new PassThrough()), BuildException);

    Assert.areEqual(`Node.js made no background program at ${silent.file}.`, missing.message);
    Assert.isTrue(failed.message.includes("no space left"), failed.message);
  }

  private static async createAsync(): Promise<TemporaryFolderFixture> {
    const folder = await TemporaryFolderFixture.createAsync("background-program-");
    for (const [file, content] of [["package.json", "{ \"type\": \"module\" }"], [BackgroundProgramTests.PART, "part"],
      ["node_modules/sample/package.json", "{ \"name\": \"sample\", \"type\": \"module\", \"exports\": \"./index.js\" }"], ["node_modules/sample/index.js", "export const answer = 42;\n"],
      [String(ProgramGate.ROLES.get("command-line")), BackgroundProgramTests.SCRIPT]] as const) {
      await mkdir(path.dirname(path.join(folder.path, "stage", file)), { recursive: true });
      await writeFile(path.join(folder.path, "stage", file), content);
    }
    return folder;
  }

  private static open(folder: string, platform: string, runner: ProcessRunner): BackgroundProgram {
    return new BackgroundProgram(path.join(folder, "resources", "background"), "sample", PackageTarget.fromProcess(platform, process.arch), runner);
  }

  private static runAsync(file: string, programArguments: readonly string[], environment: NodeJS.ProcessEnv = {}): Promise<{ readonly exitCode: number; readonly text: string }> {
    return new Promise(resolve => execFile(file, [...programArguments], { env: { ...process.env, NODE_OPTIONS: undefined, ...environment }, timeout: BackgroundProgramTests.LIMIT, killSignal: "SIGKILL" },
      (error, output, errors) => resolve({ exitCode: Object.isNull(error) ? 0 : Number(error.code),
        text: error?.killed === true ? `${file} ${programArguments.join(" ")} ran out of ${String(BackgroundProgramTests.LIMIT)} ms and was ended:\n${output}${errors}` : output + errors })));
  }
}
