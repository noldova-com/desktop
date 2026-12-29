/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcessByStdio, spawn } from "node:child_process";
import { once } from "node:events";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Readable } from "node:stream";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { OwnershipLock, RuntimeEntry } from "@noldova/desktop.runtime";

import { CoverageEnvironmentFixture } from "../fixtures/coverage-environment.fixture.js";
import { HeldSaveFixture } from "../fixtures/held-save.fixture.js";
import { QuickExitFixture } from "../fixtures/quick-exit.fixture.js";
import { RuntimeCopyFixture } from "../fixtures/runtime-copy.fixture.js";
import { RuntimeHostFixture } from "../fixtures/runtime-host.fixture.js";
import { StuckReadFixture } from "../fixtures/stuck-read.fixture.js";
import { WaitFixture } from "../fixtures/wait.fixture.js";

@TestClass
export class RuntimeProgramTests {
  private static readonly UNREACHED: string = "No client reached the runtime within its launch timeout of 300 ms, so it stopped.";
  private static readonly OUTPUT_WATCH: string = "data:text/javascript,import { errorMonitor } from 'node:events'; globalThis.failedOutputs = new Set(); "
    + "for (const output of [process.stdout, process.stderr]) output.on(errorMonitor, () => globalThis.failedOutputs.add(output));";
  private static readonly STOP_LIMIT: number = 15_000;
  private static readonly EXIT_LIMIT: number = 10_000;
  private static readonly DEFAULT_LIMIT: number = 3_000;

  @TestMethod
  public endsItsProcessThreeSecondsAfterItHasStoppedAndNamesWhatIsStillOpen(): Promise<void> {
    return RuntimeProgramTests.endsWithATimerLeftAsync(RuntimeProgramTests.DEFAULT_LIMIT, ["--import", "data:text/javascript,setInterval(() => undefined, 3_600_000);", RuntimeEntry.entryPath]);
  }

  @TestMethod
  public async endsItsProcessWhenAModuleLeavesATimerOpen(): Promise<void> {
    await using copy = await RuntimeCopyFixture.createAsync();
    await copy.addModuleAsync("notes", "export class RuntimePart { async activateAsync() { setInterval(() => undefined, 3_600_000); } async deactivateAsync() {} }");
    await using quick = await QuickExitFixture.createAsync(copy.entryPath);

    await RuntimeProgramTests.endsWithATimerLeftAsync(QuickExitFixture.limit, [quick.entryPath]);
  }

  @TestMethod
  public async endsItsProcessWhenAFileReadNeverEndsAndNamesTheExitCodeItWouldHaveHad(): Promise<void> {
    await using stuck = await StuckReadFixture.createAsync();
    await using quick = await QuickExitFixture.createAsync(RuntimeEntry.entryPath);

    await RuntimeProgramTests.runAsync(async fixture => {
      const [code, lines] = await RuntimeProgramTests.endAsync([...stuck.importArguments, quick.entryPath], fixture);

      RuntimeProgramTests.verifyEnded(QuickExitFixture.limit, code, lines);
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public async keepsEverySaveAModuleMakesAsItStopsWhenAFileReadNeverEnds(): Promise<void> {
    await using stuck = await StuckReadFixture.createAsync();
    await using copy = await RuntimeCopyFixture.createAsync();
    await copy.addModuleAsync("notes", [
      "import { setTimeout as delay } from \"node:timers/promises\";",
      `import { Migration } from ${JSON.stringify(copy.packageUrl)};`,
      "export class RuntimePart {",
      "  migrations = [new Migration(\"create-saves\", [\"CREATE TABLE saves (value INTEGER NOT NULL) STRICT\"])];",
      "  async activateAsync(context) { this.database = context.database; }",
      "  async deactivateAsync() {",
      "    for (let value = 1; value <= 4; value++) {",
      "      await delay(400);",
      "      this.database.run(\"INSERT INTO saves (value) VALUES (?)\", value);",
      "    }",
      "  }",
      "}"
    ].join("\n"));
    await using quick = await QuickExitFixture.createAsync(copy.entryPath);

    await RuntimeProgramTests.runAsync(async fixture => {
      const [code, lines] = await RuntimeProgramTests.endAsync([...stuck.importArguments, quick.entryPath], fixture);

      RuntimeProgramTests.verifyEnded(QuickExitFixture.limit, code, lines);
      Assert.areEqual("1,2,3,4", await RuntimeProgramTests.readSavesAsync(fixture));
    });
  }

  @TestMethod
  public async waitsForABackgroundSaveHeldPastTheExitLimitWhenAFileReadNeverEnds(): Promise<void> {
    await using stuck = await StuckReadFixture.createAsync();
    await using copy = await RuntimeCopyFixture.createAsync();
    await copy.addModuleAsync("notes", [
      "import { once } from \"node:events\";",
      `import { Migration } from ${JSON.stringify(copy.packageUrl)};`,
      "export class RuntimePart {",
      "  migrations = [new Migration(\"create-saves\", [\"CREATE TABLE saves (value INTEGER NOT NULL) STRICT\"])];",
      "  async activateAsync(context) {",
      "    this.database = context.database;",
      "    this.database.backgroundSaves.start();",
      "  }",
      "  async deactivateAsync() {",
      `    const channel = new BroadcastChannel(${JSON.stringify(HeldSaveFixture.CHANNEL)});`,
      "    const held = once(channel, \"message\");",
      "    this.database.run(\"INSERT INTO saves (value) VALUES (1)\");",
      "    void this.database.backgroundSaves.savedAsync();",
      "    await held;",
      "    channel.close();",
      "  }",
      "}"
    ].join("\n"));
    await using quick = await QuickExitFixture.createAsync(copy.entryPath);

    await RuntimeProgramTests.runAsync(async fixture => {
      const save = await HeldSaveFixture.createAsync(fixture.root);
      const [code, lines] = await RuntimeProgramTests.endAsync([...stuck.importArguments, ...save.requireArguments, quick.entryPath], fixture);

      RuntimeProgramTests.verifyEnded(QuickExitFixture.limit, code, lines);
      Assert.areEqual(HeldSaveFixture.FLUSHED, await save.readAsync());
      Assert.areEqual("1", await RuntimeProgramTests.readSavesAsync(fixture));
    });
  }

  @TestMethod
  public async letsAModuleTakeLongerToStopThanTheExitLimitAndEndsByItselfOnceNothingIsOpen(): Promise<void> {
    await using copy = await RuntimeCopyFixture.createAsync();
    await copy.addModuleAsync("notes", [
      "import { mkdirSync, writeFileSync } from \"node:fs\";",
      "import { setTimeout as delay } from \"node:timers/promises\";",
      "export class RuntimePart {",
      "  async activateAsync(context) { this.folder = context.moduleFolder; this.timer = setInterval(() => undefined, 3_600_000); }",
      "  async deactivateAsync() { await delay(3_500); clearInterval(this.timer); mkdirSync(this.folder, { recursive: true }); writeFileSync(`${this.folder}/stopped`, \"yes\"); }",
      "}"
    ].join("\n"));

    await RuntimeProgramTests.runAsync(async fixture => {
      const [code, lines] = await RuntimeProgramTests.endAsync([copy.entryPath], fixture);

      Assert.areEqual(JSON.stringify([1, [RuntimeProgramTests.UNREACHED]]), JSON.stringify([code, lines]));
      Assert.areEqual("yes", await readFile(path.join(fixture.dataDirectory.root, "modules", "notes", "stopped"), "utf8"));
    });
  }

  @TestMethod
  public async namesAModuleWhoseStopNeverEndsAndKeepsTheDataDirectoryUntilItsProcessIsEnded(): Promise<void> {
    await using copy = await RuntimeCopyFixture.createAsync();
    await copy.addModuleAsync("notes", "export class RuntimePart { async activateAsync() { setInterval(() => undefined, 3_600_000); } deactivateAsync() { return new Promise(() => undefined); } }");

    await RuntimeProgramTests.runAsync(async fixture => {
      const child = RuntimeProgramTests.start([copy.entryPath], fixture);
      const closed = once(child, "close");
      child.stderr.resume();
      try {
        await WaitFixture.untilAsync(async () => (await RuntimeProgramTests.readLogAsync(fixture)).includes("still stopping"), RuntimeProgramTests.STOP_LIMIT);

        await RuntimeProgramTests.verifyStillStoppingAsync(fixture);
        Assert.isNull(child.exitCode);
        Assert.isTrue(OwnershipLock.isOwned(fixture.dataDirectory));
      }
      finally {
        child.kill("SIGKILL");
        await closed;
      }
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public async namesAModuleWhoseStopNeverEndsBeforeItsProcessEndsByItselfWithNothingOpen(): Promise<void> {
    await using copy = await RuntimeCopyFixture.createAsync();
    await copy.addModuleAsync("notes", "export class RuntimePart { async activateAsync() {} deactivateAsync() { return new Promise(() => undefined); } }");

    await RuntimeProgramTests.runAsync(async fixture => {
      const child = RuntimeProgramTests.start([copy.entryPath], fixture);
      const closed = once(child, "close");
      child.stderr.resume();
      try {
        const [code] = await RuntimeProgramTests.withinAsync(closed, RuntimeProgramTests.STOP_LIMIT, "The runtime with nothing open did not end");

        await RuntimeProgramTests.verifyStillStoppingAsync(fixture);
        Assert.areEqual(0, code);
        Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      }
      finally {
        child.kill("SIGKILL");
        await closed;
      }
    });
  }

  @TestMethod
  public async goesOnWhenNobodyReadsItsOutputAnyMore(): Promise<void> {
    await using copy = await RuntimeCopyFixture.createAsync();
    await copy.addModuleAsync("notes", [
      "import { mkdirSync, writeFileSync } from \"node:fs\";",
      "import { setImmediate as turn } from \"node:timers/promises\";",
      "const writeAsync = output => new Promise(resolve => output.write(\"A line nobody reads.\\n\", error => resolve(error ? \"failed\" : \"done\")));",
      "const laterAsync = async output => {",
      "  const alone = await writeAsync(output);",
      "  output.cork();",
      "  const together = [writeAsync(output), writeAsync(output)];",
      "  output.uncork();",
      "  return [alone, ...await Promise.all(together)].join();",
      "};",
      "const failAsync = async output => {",
      "  const end = performance.now() + 5_000;",
      "  while (!globalThis.failedOutputs.has(output) && performance.now() < end) {",
      "    await writeAsync(output);",
      "    await turn();",
      "  }",
      "  if (!globalThis.failedOutputs.has(output))",
      "    throw new Error(\"No write failed.\");",
      "  return await laterAsync(output);",
      "};",
      "export class RuntimePart {",
      "  async activateAsync(context) {",
      "    process.stderr.write(\"A line of another part.\\n\");",
      "    const outcomes = [await failAsync(process.stdout), await failAsync(process.stderr)];",
      "    mkdirSync(context.moduleFolder, { recursive: true });",
      "    writeFileSync(`${context.moduleFolder}/outcomes`, outcomes.join(\",\"));",
      "  }",
      "  async deactivateAsync() {}",
      "}"
    ].join("\n"));

    await RuntimeProgramTests.runAsync(async fixture => {
      const child = spawn(process.execPath, ["--import", RuntimeProgramTests.OUTPUT_WATCH, copy.entryPath, ...RuntimeProgramTests.argumentsOf(fixture)], {
        env: CoverageEnvironmentFixture.forChild(process.env),
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true
      });
      const closed = once(child, "close");
      child.stdout.destroy();
      child.stderr.destroy();
      try {
        await RuntimeProgramTests.withinAsync(closed, RuntimeProgramTests.STOP_LIMIT, "The runtime did not stop");
        const outcomes = await readFile(path.join(fixture.dataDirectory.root, "modules", "notes", "outcomes"), "utf8");

        Assert.areEqual("done,done,done,done,done,done", outcomes);
        Assert.isFalse((await RuntimeProgramTests.readLogAsync(fixture)).includes("EPIPE"));
      }
      finally {
        child.kill("SIGKILL");
        await closed;
      }
    });
  }

  private static async verifyStillStoppingAsync(fixture: RuntimeHostFixture): Promise<void> {
    const log = await RuntimeProgramTests.readLogAsync(fixture);
    Assert.isTrue(/The module notes \S+ is still stopping after 5000 ms, and the runtime waits for it\.\r?\n$/u.test(log), log);
  }

  private static readLogAsync(fixture: RuntimeHostFixture): Promise<string> {
    return readFile(fixture.dataDirectory.runtimeLog, "utf8").catch(() => String.empty);
  }

  private static endsWithATimerLeftAsync(limit: number, program: readonly string[]): Promise<void> {
    return RuntimeProgramTests.runAsync(async fixture => {
      const [code, lines] = await RuntimeProgramTests.endAsync(program, fixture);

      RuntimeProgramTests.verifyEnded(limit, code, lines);
      Assert.isTrue(/\bTimeout\b/u.test(String(lines[1])), lines[1]);
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  private static async readSavesAsync(fixture: RuntimeHostFixture): Promise<string> {
    const folder = path.join(fixture.dataDirectory.root, "modules", "notes");
    const [file] = (await readdir(folder)).filter(t => t.endsWith(".sqlite"));
    using database = new DatabaseSync(path.join(folder, String(file)), { readOnly: true });
    return database.prepare("SELECT value FROM saves ORDER BY value").all().map(t => t["value"]).join(",");
  }

  private static verifyEnded(limit: number, code: unknown, lines: readonly string[]): void {
    Assert.areEqual(2, lines.length, lines.join("\n"));
    Assert.areEqual(RuntimeProgramTests.UNREACHED, lines[0]);
    Assert.isTrue(String(lines[1]).startsWith(`The runtime stopped, but its process still ran ${limit} ms later, so it was ended. Its exit code would have been 1. Still open: `), lines[1]);
    Assert.areEqual(process.platform === "win32" ? 1 : null, code);
  }

  private static argumentsOf(fixture: RuntimeHostFixture): readonly string[] {
    return ["--data-dir", fixture.dataDirectory.root, "--idle-grace", "20", "--launch-timeout", "300"];
  }

  private static start(program: readonly string[], fixture: RuntimeHostFixture): ChildProcessByStdio<null, null, Readable> {
    return spawn(process.execPath, [...program, ...RuntimeProgramTests.argumentsOf(fixture)], {
      env: CoverageEnvironmentFixture.forChild(process.env),
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true
    });
  }

  private static async endAsync(program: readonly string[], fixture: RuntimeHostFixture): Promise<[unknown, readonly string[]]> {
    const child = RuntimeProgramTests.start(program, fixture);
    let output = String.empty;
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => output += chunk);
    const stopped = once(child.stderr, "data");
    const closed = once(child, "close");
    try {
      await RuntimeProgramTests.withinAsync(Promise.race([stopped, closed]), RuntimeProgramTests.STOP_LIMIT, "The runtime did not stop");
      const [code] = await RuntimeProgramTests.withinAsync(closed, RuntimeProgramTests.EXIT_LIMIT, "The stopped runtime's process did not end");
      return [code, output.trimEnd().split(/\r?\n/u)];
    }
    finally {
      child.kill("SIGKILL");
      await closed;
    }
  }

  private static async withinAsync<T>(outcome: Promise<T>, limit: number, failure: string): Promise<T> {
    const late = once(AbortSignal.timeout(limit), "abort").then(() => Promise.reject(new Error(`${failure} within ${limit} ms.`)));
    return await Promise.race([outcome, late]);
  }

  private static async runAsync(test: (fixture: RuntimeHostFixture) => Promise<void>): Promise<void> {
    await using fixture = await RuntimeHostFixture.createAsync();
    await test(fixture);
  }
}
