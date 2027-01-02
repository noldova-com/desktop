/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, open, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";
import { text } from "node:stream/consumers";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ProgramGate } from "../../../src/services/packaging/program-gate.js";
import { TemporaryFolderFixture } from "../../fixtures/temporary-folder.fixture.js";

@TestClass
export class ProgramGateTests {
  private static readonly MARK: string = "programGateTest";
  private static readonly PART: string = "node_modules/sample/part.node";
  private static readonly ROLE: string = "node_modules/@noldova/desktop.cli/services/cli-entry.js";

  @TestMethod
  public async runsOnlyItsRolesAsync(): Promise<void> {
    await using folder = await ProgramGateTests.createAsync();
    const gate = ProgramGateTests.open(folder.path);

    Assert.areEqual(path.join(folder.path, "inside", ProgramGateTests.ROLE), gate.locateRole("command-line"));
    for (const role of [String.empty, "-e", "--inspect=0", "./other.js", "__proto__", "Runtime"])
      Assert.isTrue(ProgramGateTests.refusal(() => gate.locateRole(role)).includes(`not as "${role}"`), role);
  }

  @TestMethod
  public async takesANativePartOnlyWithTheBytesItWasBuiltWithAsync(): Promise<void> {
    await using folder = await ProgramGateTests.createAsync();
    const gate = ProgramGateTests.open(folder.path);
    const inside = path.join(folder.path, "inside", ProgramGateTests.PART);
    const outside = path.join(folder.path, "app.asar.unpacked", ProgramGateTests.PART);

    gate.checkOutsideFiles();
    Assert.areEqual(outside, gate.locateOutside(inside));
    await writeFile(outside, "other");
    Assert.areEqual(`Error: ${outside} is not the file this program was built with.`, ProgramGateTests.refusal(() => gate.checkOutsideFiles()));
    Assert.areEqual(`Error: ${outside} is not the file this program was built with.`, ProgramGateTests.refusal(() => gate.locateOutside(inside)));
    Assert.areEqual(`Error: ${outside} is no file of this program.`, ProgramGateTests.refusal(() => gate.locateOutside(outside)));
  }

  @TestMethod
  public async refusesAMissingPartAndAnUnreadableListAsync(): Promise<void> {
    await using folder = await ProgramGateTests.createAsync(["node_modules/sample/missing.node"]);
    const gate = ProgramGateTests.open(folder.path);

    Assert.isTrue(ProgramGateTests.refusal(() => gate.checkOutsideFiles()).includes("ENOENT"));
    await writeFile(path.join(folder.path, "inside", ProgramGate.LIST), "{}");
    Assert.areEqual(`Error: ${ProgramGate.LIST} lists no files.`, ProgramGateTests.refusal(() => gate.checkOutsideFiles()));
  }

  @TestMethod
  public async loadsModulesOnlyFromInsideAsync(): Promise<void> {
    await using folder = await ProgramGateTests.createAsync();
    const gate = ProgramGateTests.open(folder.path);

    gate.requireInside("node:fs");
    gate.requireInside(pathToFileURL(path.join(folder.path, "inside", "any.js")).href);
    for (const url of [pathToFileURL(path.join(folder.path, "inside-other", "any.js")).href, pathToFileURL(path.join(folder.path, "inside")).href, "data:text/javascript,1", "https://example.test/a.js"])
      Assert.areEqual(`Error: ${url} is no file of this program.`, ProgramGateTests.refusal(() => gate.requireInside(url)));
  }

  @TestMethod
  public async startsARoleWithItsArgumentsBehindTheGateAsync(): Promise<void> {
    await using folder = await ProgramGateTests.createAsync();
    const loaded: string[] = [];
    const running = ProgramGateTests.createProcess(folder.path, ["command-line", "--flag", "value"], loaded);
    const other = path.join(folder.path, "other.mjs");
    await writeFile(other, "export {};\n");

    const before = Object.getOwnPropertyDescriptor(globalThis, ProgramGateTests.MARK);
    const original = running.dlopen;
    let refusal = String.empty;
    let mark: unknown;
    try {
      using guard = await ProgramGate.startAsync(running, path.join(folder.path, "inside"), ProgramGateTests.loadAsync);
      Assert.isNotNull(guard);
      await import(pathToFileURL(other).href).catch((error: unknown) => {
        refusal = String(error);
      });
      running.dlopen({}, path.join(folder.path, "inside", ProgramGateTests.PART));
      mark = Reflect.get(globalThis, ProgramGateTests.MARK);
    }
    finally {
      Reflect.deleteProperty(globalThis, ProgramGateTests.MARK);
      if (!Object.isUndefined(before))
        Object.defineProperty(globalThis, ProgramGateTests.MARK, before);
    }

    Assert.areEqual([running.execPath, path.join(folder.path, "inside", ProgramGateTests.ROLE), "--flag", "value"].join("|"), running.argv.join("|"));
    Assert.areEqual("started", mark);
    Assert.isTrue(running.dlopen === original);
    Assert.areEqual(`Error: ${pathToFileURL(other).href} is no file of this program.`, refusal);
    Assert.areEqual(path.join(folder.path, "app.asar.unpacked", ProgramGateTests.PART), loaded.join("|"));
  }

  @TestMethod
  public async opensTheGateAgainWhenItsRoleFailsToLoadAsync(): Promise<void> {
    await using folder = await ProgramGateTests.createAsync();
    const running = ProgramGateTests.createProcess(folder.path, ["command-line"], []);
    const original = running.dlopen;
    const other = path.join(folder.path, "other.mjs");
    await writeFile(other, "export const answer = 42;\n");
    await writeFile(path.join(folder.path, "inside", ProgramGateTests.ROLE), "throw new Error(\"made up\");\n");

    const failure = await Assert.throwsAsync(() => ProgramGate.startAsync(running, path.join(folder.path, "inside"), ProgramGateTests.loadAsync), Error);
    const loaded: unknown = await import(pathToFileURL(other).href);

    Assert.areEqual("made up", failure.message);
    Assert.isTrue(running.dlopen === original);
    Assert.areEqual(42, Object.isObject(loaded) ? Reflect.get(loaded, "answer") : null);
  }

  @TestMethod
  public async startsNothingForAnUnknownRoleOrAChangedPartAsync(): Promise<void> {
    await using folder = await ProgramGateTests.createAsync();
    const unknown = ProgramGateTests.createProcess(folder.path, [], []);
    const changed = ProgramGateTests.createProcess(folder.path, ["command-line"], []);

    const first = await ProgramGate.startAsync(unknown, path.join(folder.path, "inside"), ProgramGateTests.loadAsync);
    await writeFile(path.join(folder.path, "app.asar.unpacked", ProgramGateTests.PART), "other");
    const second = await ProgramGate.startAsync(changed, path.join(folder.path, "inside"), ProgramGateTests.loadAsync);
    unknown.stderr.end();
    changed.stderr.end();

    Assert.isNull(first);
    Assert.isNull(second);
    Assert.areEqual(ProgramGate.REFUSED, unknown.exitCode);
    Assert.areEqual(ProgramGate.REFUSED, changed.exitCode);
    Assert.areEqual(3, changed.argv.length);
    Assert.areEqual("Error: This program runs only as one of runtime, terminal-host, command-line, not as \"\".\n", await text(unknown.stderr));
    Assert.isTrue((await text(changed.stderr)).endsWith("is not the file this program was built with.\n"));
  }

  @TestMethod
  public async leavesARefusedRoleItsExitCodeAsync(): Promise<void> {
    await using folder = await ProgramGateTests.createAsync();
    const codes: number[] = [];
    const refused = ProgramGateTests.createEnding(folder.path, -1, codes, "other");

    await ProgramGate.runAsync(refused, path.join(folder.path, "inside"), ProgramGateTests.loadAsync);

    Assert.areEqual(ProgramGate.REFUSED, refused.exitCode);
    Assert.areEqual(0, codes.length);
  }

  @TestMethod
  public async writesTheStartOfAFailureAndEndsTheProgramAsync(): Promise<void> {
    await using folder = await ProgramGateTests.createAsync();
    const errors = path.join(folder.path, "errors.txt");
    const codes: number[] = [];
    await writeFile(path.join(folder.path, "inside", ProgramGateTests.ROLE), "throw new Error(`made up ${\"long \".repeat(5000)}`);\n");
    await using file = await open(errors, "w");
    const written = ProgramGateTests.createEnding(folder.path, file.fd, codes);
    const closed = ProgramGateTests.createEnding(folder.path, -1, codes);

    await ProgramGate.runAsync(written, path.join(folder.path, "inside"), ProgramGateTests.loadAsync);
    await Assert.throwsAsync(() => ProgramGate.runAsync(closed, path.join(folder.path, "inside"), ProgramGateTests.loadAsync), RangeError);

    const content = await readFile(errors, "utf8");
    Assert.isTrue(content.startsWith("Error: made up long "), content.slice(0, 100));
    Assert.areEqual(8001, content.length);
    Assert.areEqual("1|1", codes.join("|"));
  }

  private static async createAsync(list: readonly string[] = [ProgramGateTests.PART]): Promise<TemporaryFolderFixture> {
    const folder = await TemporaryFolderFixture.createResolvedAsync("program-gate-");
    for (const [file, content] of [[`inside/${ProgramGateTests.PART}`, "part"], [`app.asar.unpacked/${ProgramGateTests.PART}`, "part"], [`inside/${ProgramGate.LIST}`, JSON.stringify(list)],
      [`inside/${ProgramGateTests.ROLE}`, "globalThis.programGateTest = \"started\";\n"], ["inside/package.json", "{ \"type\": \"module\" }"]] as const) {
      await mkdir(path.dirname(path.join(folder.path, file)), { recursive: true });
      await writeFile(path.join(folder.path, file), content);
    }
    return folder;
  }

  private static loadAsync(address: string): Promise<unknown> {
    return import(address);
  }

  private static createEnding(folder: string, errors: number, codes: number[], role: string = "command-line"): Parameters<typeof ProgramGate.runAsync>[0] {
    return {
      ...ProgramGateTests.createProcess(folder, [role], []),
      stderr: Object.assign(new PassThrough(), { fd: errors, isTTY: false }) as PassThrough & NodeJS.Process["stderr"],
      exit: code => {
        codes.push(code);
      }
    };
  }

  private static open(folder: string): ProgramGate {
    return new ProgramGate(path.join(folder, "inside"), path.join(folder, "app.asar.unpacked"));
  }

  private static createProcess(folder: string, programArguments: readonly string[], loaded: string[]):
    Pick<NodeJS.Process, "argv" | "dlopen" | "execPath" | "exitCode"> & { readonly stderr: PassThrough & NodeJS.Process["stderr"] } {
    const execPath = path.join(folder, "background", "sample-background");
    return {
      argv: [execPath, execPath, ...programArguments],
      dlopen: (_, file) => {
        loaded.push(file);
      },
      execPath,
      exitCode: undefined,
      stderr: Object.assign(new PassThrough(), { fd: 2 as const, isTTY: false }) as PassThrough & NodeJS.Process["stderr"]
    };
  }

  private static refusal(run: () => unknown): string {
    try {
      run();
    }
    catch (error) {
      return String(error);
    }
    return String.empty;
  }
}
