/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PassThrough, Writable } from "node:stream";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { DiscoveryReader, type IPosixProcessAddon, NativeAddon, OwnershipLock, PosixResponsibilityApi, RuntimeEntry } from "@noldova/desktop.runtime";

import { AddonModuleFixture } from "../fixtures/addon-module.fixture.js";
import { CoverageEnvironmentFixture } from "../fixtures/coverage-environment.fixture.js";
import { HeldSaveFixture } from "../fixtures/held-save.fixture.js";
import { QuickExitFixture } from "../fixtures/quick-exit.fixture.js";
import { RuntimeCopyFixture } from "../fixtures/runtime-copy.fixture.js";
import { RuntimeHostFixture } from "../fixtures/runtime-host.fixture.js";
import { StuckReadFixture } from "../fixtures/stuck-read.fixture.js";
import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";
import { UnreadableErrorFixture } from "../fixtures/unreadable-error.fixture.js";
import { UpdateBarrierFixture } from "../fixtures/update-barrier.fixture.js";

@TestClass
export class RuntimeEntryTests {
  private static readonly UNREACHED: string = "No client reached the runtime within its launch timeout of 300 ms, so it stopped.";
  private static readonly STOP_LIMIT: number = 15_000;
  private static readonly EXIT_LIMIT: number = 10_000;
  private static readonly DEFAULT_LIMIT: number = 3_000;
  private static readonly USAGE: string = "Usage: runtime-entry --data-dir <absolute path> [--idle-grace <milliseconds>] [--launch-timeout <milliseconds>] [--start-log <start log name>] [--installation-dir <folder>]";

  @TestMethod
  public explainsItsUsage(): Promise<void> {
    return RuntimeEntryTests.runAsync(async (_fixture, signals, error) => {
      const code = await RuntimeEntry.runAsync(["--idle-grace", "5"], process.platform, process.env, signals, error);

      Assert.areEqual(2, code);
      Assert.areEqual(`ArgumentException: The --data-dir argument is required. (Parameter 'arguments')\n${RuntimeEntryTests.USAGE}\n`, RuntimeEntryTests.read(error));
    });
  }

  @TestMethod
  public endsQuietlyWhenAnotherRuntimeOwnsTheDirectory(): Promise<void> {
    return RuntimeEntryTests.runAsync(async (fixture, signals, error) => {
      using lock = OwnershipLock.acquire(fixture.dataDirectory);

      const code = await RuntimeEntry.runAsync(["--data-dir", fixture.dataDirectory.root], process.platform, process.env, signals, error);

      Assert.areEqual(3, code);
      Assert.areEqual(String.empty, RuntimeEntryTests.read(error));
      Assert.isTrue(lock.isHeld);
    });
  }

  @TestMethod
  public reportsAFailureToStart(): Promise<void> {
    return RuntimeEntryTests.runAsync(async (fixture, signals, error) => {
      await mkdir(fixture.root, { recursive: true });
      await writeFile(fixture.dataDirectory.root, "not a folder");

      const code = await RuntimeEntry.runAsync(["--data-dir", fixture.dataDirectory.root], process.platform, process.env, signals, error);

      Assert.areEqual(1, code);
      Assert.isTrue(RuntimeEntryTests.read(error).startsWith("Error: "));
    });
  }

  @TestMethod
  public exitsWithTheUpdatingCodeWhileAnUpdateHoldsItsInstallation(): Promise<void> {
    return RuntimeEntryTests.runAsync(async (fixture, signals, error) => {
      await using folder = await TemporaryFolderFixture.createAsync();
      const installation = UpdateBarrierFixture.open(folder.path);
      await UpdateBarrierFixture.holdAsync(installation);

      const code = await RuntimeEntry.runAsync(["--data-dir", fixture.dataDirectory.root, "--installation-dir", installation.folder], process.platform, process.env, signals, error);

      Assert.areEqual(4, code);
      Assert.isTrue(RuntimeEntryTests.read(error).includes("Noldova Desktop Sample is installing an update.\n"));
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      Assert.areEqual(1, (await readdir(installation.recordFolder)).length);
    });
  }

  @TestMethod
  public stopsOnASignal(): Promise<void> {
    return RuntimeEntryTests.runAsync(async (fixture, signals, error) => {
      const listening = RuntimeEntryTests.waitForListenerAsync(signals, "uncaughtExceptionMonitor");
      const running = RuntimeEntry.runAsync(["--data-dir", fixture.dataDirectory.root, "--idle-grace", "60000"], process.platform, process.env, signals, error);
      const endedWith = await Promise.race([listening.then(() => null), running]);
      Assert.isNull(endedWith, `the runtime ended before it started: ${RuntimeEntryTests.read(error)}`);
      Assert.isNotNull(await DiscoveryReader.readAsync(fixture.dataDirectory));
      Assert.areEqual("1,1,1", ["SIGTERM", "SIGINT", "SIGHUP"].map(t => signals.listenerCount(t)).join(","));

      signals.emit("SIGTERM");

      Assert.areEqual(0, await running);
      Assert.areEqual("0,0,0", ["SIGTERM", "SIGINT", "SIGHUP"].map(t => signals.listenerCount(t)).join(","));
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public stopsAndSaysWhyWhenNoClientReachesItWithinItsLaunchTimeout(): Promise<void> {
    return RuntimeEntryTests.runAsync(async (fixture, signals, error) => {
      const code = await RuntimeEntry.runAsync(["--data-dir", fixture.dataDirectory.root, "--idle-grace", "20", "--launch-timeout", "50"], process.platform, process.env, signals, error);

      Assert.areEqual(1, code);
      Assert.areEqual("No client reached the runtime within its launch timeout of 50 ms, so it stopped.\n", RuntimeEntryTests.read(error));
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public writesWhenStartupReachesEachStepToItsLogAtDebugLevelAndKeepsTheLevelFromWhatItStarts(): Promise<void> {
    return RuntimeEntryTests.runAsync(async (fixture, signals, error) => {
      const environment = process.env;
      const level = environment["NOLDOVA_DESKTOP_LOG_LEVEL"];
      environment["NOLDOVA_DESKTOP_LOG_LEVEL"] = "debug";
      try {
        const listening = RuntimeEntryTests.waitForListenerAsync(signals, "uncaughtExceptionMonitor");
        const running = RuntimeEntry.runAsync(["--data-dir", fixture.dataDirectory.root, "--idle-grace", "60000"], process.platform, environment, signals, error);
        const endedWith = await Promise.race([listening.then(() => null), running]);
        Assert.isNull(endedWith, `the runtime ended before it started: ${RuntimeEntryTests.read(error)}`);

        signals.emit("SIGTERM");

        Assert.areEqual(0, await running);
        const phases = (await readFile(fixture.dataDirectory.runtimeLog, "utf8")).split("\n").flatMap(t => /Debug: startup reached (?<phase>[^,]+?) at /u.exec(t)?.groups?.["phase"] ?? [])
          .filter(t => !/^module .+ activated$/u.test(t));
        Assert.areEqual(JSON.stringify(["runtime entry run", "module declarations read", "ownership taken", "log opened", "installation joined", "AppImage copies removed", "data directory inspected",
          "database opened", "earlier discovery withdrawn", "staged file grants cleared", "modules activated", "listening", "discovery published"]), JSON.stringify(phases));
        Assert.isFalse(Object.hasOwn(environment, "NOLDOVA_DESKTOP_LOG_LEVEL"));
      } finally {
        RuntimeEntryTests.restore(environment, level);
      }
    });
  }

  @TestMethod
  public writesNoStartupStepsToItsLogWithoutTheDebugLevel(): Promise<void> {
    return RuntimeEntryTests.runAsync(async (fixture, signals, error) => {
      const environment = process.env;
      const level = environment["NOLDOVA_DESKTOP_LOG_LEVEL"];
      environment["NOLDOVA_DESKTOP_LOG_LEVEL"] = "info";
      try {
        await RuntimeEntry.runAsync(["--data-dir", fixture.dataDirectory.root, "--idle-grace", "20", "--launch-timeout", "50"], process.platform, environment, signals, error);

        Assert.isFalse((await readFile(fixture.dataDirectory.runtimeLog, "utf8")).includes("Debug:"));
        Assert.isFalse(Object.hasOwn(environment, "NOLDOVA_DESKTOP_LOG_LEVEL"));
      } finally {
        RuntimeEntryTests.restore(environment, level);
      }
    });
  }

  @TestMethod
  public endsAsAProgramThatNoClientReachesAtItsLaunchTimeout(): Promise<void> {
    return RuntimeEntryTests.runAsync(async fixture => {
      const startedAt = Date.now();
      const child = spawn(process.execPath, [RuntimeEntry.entryPath, "--data-dir", fixture.dataDirectory.root, "--idle-grace", "20", "--launch-timeout", "300"], {
        env: CoverageEnvironmentFixture.forChild(process.env),
        stdio: ["ignore", "ignore", "pipe"],
        windowsHide: true
      });
      let output = String.empty;
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => output += chunk);

      const [code] = await once(child, "exit");

      Assert.areEqual(1, code);
      Assert.areEqual("No client reached the runtime within its launch timeout of 300 ms, so it stopped.\n", output.replaceAll("\r\n", "\n"));
      Assert.isTrue(Date.now() - startedAt >= 300, "it waited for its launch timeout");
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public endsItsProcessThreeSecondsAfterItHasStoppedAndNamesWhatIsStillOpen(): Promise<void> {
    return RuntimeEntryTests.endsWithATimerLeftAsync(RuntimeEntryTests.DEFAULT_LIMIT, ["--import", "data:text/javascript,setInterval(() => undefined, 3_600_000);", RuntimeEntry.entryPath]);
  }

  @TestMethod
  public async endsItsProcessWhenAModuleLeavesATimerOpen(): Promise<void> {
    await using copy = await RuntimeCopyFixture.createAsync();
    await copy.addModuleAsync("notes", "export class RuntimePart { async activateAsync() { setInterval(() => undefined, 3_600_000); } async deactivateAsync() {} }");
    await using quick = await QuickExitFixture.createAsync(copy.entryPath);

    await RuntimeEntryTests.endsWithATimerLeftAsync(QuickExitFixture.limit, [quick.entryPath]);
  }

  @TestMethod
  public async endsItsProcessWhenAFileReadNeverEndsAndNamesTheExitCodeItWouldHaveHad(): Promise<void> {
    await using stuck = await StuckReadFixture.createAsync();
    await using quick = await QuickExitFixture.createAsync(RuntimeEntry.entryPath);

    await RuntimeEntryTests.runAsync(async fixture => {
      const [code, lines] = await RuntimeEntryTests.endAsync([...stuck.importArguments, quick.entryPath], fixture);

      RuntimeEntryTests.verifyEnded(QuickExitFixture.limit, code, lines);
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

    await RuntimeEntryTests.runAsync(async fixture => {
      const [code, lines] = await RuntimeEntryTests.endAsync([...stuck.importArguments, quick.entryPath], fixture);

      RuntimeEntryTests.verifyEnded(QuickExitFixture.limit, code, lines);
      Assert.areEqual("1,2,3,4", await RuntimeEntryTests.readSavesAsync(fixture));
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

    await RuntimeEntryTests.runAsync(async fixture => {
      const save = await HeldSaveFixture.createAsync(fixture.root);
      const [code, lines] = await RuntimeEntryTests.endAsync([...stuck.importArguments, ...save.requireArguments, quick.entryPath], fixture);

      RuntimeEntryTests.verifyEnded(QuickExitFixture.limit, code, lines);
      Assert.areEqual(HeldSaveFixture.FLUSHED, await save.readAsync());
      Assert.areEqual("1", await RuntimeEntryTests.readSavesAsync(fixture));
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
      "  async deactivateAsync() { await delay(1_600); clearInterval(this.timer); mkdirSync(this.folder, { recursive: true }); writeFileSync(`${this.folder}/stopped`, \"yes\"); }",
      "}"
    ].join("\n"));
    await using quick = await QuickExitFixture.createAsync(copy.entryPath);

    await RuntimeEntryTests.runAsync(async fixture => {
      const [code, lines] = await RuntimeEntryTests.endAsync([quick.entryPath], fixture);

      Assert.areEqual(JSON.stringify([1, [RuntimeEntryTests.UNREACHED]]), JSON.stringify([code, lines]));
      Assert.areEqual("yes", await readFile(path.join(fixture.dataDirectory.root, "modules", "notes", "stopped"), "utf8"));
    });
  }

  @TestMethod
  public stopsOnAHangUpAsOnATerminate(): Promise<void> {
    return RuntimeEntryTests.runAsync(async (fixture, signals, error) => {
      const listening = RuntimeEntryTests.waitForListenerAsync(signals, "uncaughtExceptionMonitor");
      const running = RuntimeEntry.runAsync(["--data-dir", fixture.dataDirectory.root, "--idle-grace", "60000"], process.platform, process.env, signals, error);
      await listening;

      signals.emit("SIGHUP");

      Assert.areEqual(0, await running);
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public logsOnceWhyItIsNotItsOwnResponsibleProcessAndNothingWhenItIs(): Promise<void> {
    return RuntimeEntryTests.runAsync(async (fixture, signals, error) => {
      await using inherited = await AddonModuleFixture.createAsync("{ readResponsibleProcessId: () => 1, readProcessPath: () => null }");
      await using own = await AddonModuleFixture.createAsync(`{ readResponsibleProcessId: () => ${process.pid}, readProcessPath: () => null }`);
      const read = async (addon: AddonModuleFixture): Promise<number> => {
        const listening = RuntimeEntryTests.waitForListenerAsync(signals, "uncaughtExceptionMonitor");
        const running = RuntimeEntry.runAsync(["--data-dir", fixture.dataDirectory.root, "--idle-grace", "60000"], process.platform, process.env, signals, error,
          new PosixResponsibilityApi(new NativeAddon<IPosixProcessAddon>(addon.file, ["readResponsibleProcessId", "readProcessPath"])));
        await listening;
        signals.emit("SIGTERM");
        Assert.areEqual(0, await running);
        return (await readFile(fixture.dataDirectory.runtimeLog, "utf8")).split("This runtime is not its own responsible process").length - 1;
      };

      Assert.areEqual(JSON.stringify([1, 0]), JSON.stringify([await read(inherited), await read(own)]));
    });
  }

  @TestMethod
  public logsAFailureToReadItsResponsibleProcessAndKeepsRunning(): Promise<void> {
    return RuntimeEntryTests.runAsync(async (fixture, signals, error) => {
      await using failing = await AddonModuleFixture.createAsync("{ readResponsibleProcessId: () => { throw new Error('The responsibility call failed.'); }, readProcessPath: () => null }");
      const listening = RuntimeEntryTests.waitForListenerAsync(signals, "uncaughtExceptionMonitor");
      const running = RuntimeEntry.runAsync(["--data-dir", fixture.dataDirectory.root, "--idle-grace", "60000"], process.platform, process.env, signals, error,
        new PosixResponsibilityApi(new NativeAddon<IPosixProcessAddon>(failing.file, ["readResponsibleProcessId", "readProcessPath"])));
      await listening;

      signals.emit("SIGTERM");

      Assert.areEqual(0, await running);
      Assert.isTrue((await readFile(fixture.dataDirectory.runtimeLog, "utf8")).includes(" Error: The responsibility call failed.\n    at "));
    });
  }

  @TestMethod
  public keepsRunningWhenItsStandardErrorFailsLater(): Promise<void> {
    return RuntimeEntryTests.runAsync(async (fixture, signals, error) => {
      const listening = RuntimeEntryTests.waitForListenerAsync(signals, "uncaughtExceptionMonitor");
      const running = RuntimeEntry.runAsync(["--data-dir", fixture.dataDirectory.root, "--idle-grace", "60000"], process.platform, process.env, signals, error);
      const endedWith = await Promise.race([listening.then(() => null), running]);
      Assert.isNull(endedWith, `the runtime ended before it started: ${RuntimeEntryTests.read(error)}`);

      error.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" }));
      Assert.throws(() => error.emit("error", new TypeError("A bug in a write.")), TypeError);
      signals.emit("SIGTERM");

      Assert.areEqual(0, await running);
      error.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" }));
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public keepsNothingInMemoryWhenWritingItsStandardErrorFails(): Promise<void> {
    return RuntimeEntryTests.runAsync(async (fixture, signals) => {
      let attempts = 0;
      const error = new Writable({
        write: (_chunk, _encoding, done) => {
          attempts++;
          done(Object.assign(new Error("EDQUOT: disk quota exceeded, write"), { code: "EDQUOT" }));
        }
      });
      const listening = RuntimeEntryTests.waitForListenerAsync(signals, "uncaughtExceptionMonitor");
      const running = RuntimeEntry.runAsync(["--data-dir", fixture.dataDirectory.root, "--idle-grace", "60000"], process.platform, process.env, signals, error);
      Assert.isNull(await Promise.race([listening.then(() => null), running]));

      error.write("A module's diagnostic.\n");
      error.write("A module's later diagnostic.\n");
      signals.emit("SIGTERM");

      Assert.areEqual(0, await running);
      Assert.areEqual(1, attempts);
      Assert.areEqual(0, error.writableLength);
    });
  }

  @TestMethod
  public writesAnUncaughtFailureToTheLog(): Promise<void> {
    return RuntimeEntryTests.runAsync(async (fixture, signals, error) => {
      const listening = RuntimeEntryTests.waitForListenerAsync(signals, "uncaughtExceptionMonitor");
      const running = RuntimeEntry.runAsync(["--data-dir", fixture.dataDirectory.root, "--idle-grace", "60000"], process.platform, process.env, signals, error);
      await listening;

      signals.emit("uncaughtExceptionMonitor", new Error("The module notes threw."));
      signals.emit("SIGTERM");

      Assert.areEqual(0, await running);
      Assert.areEqual(0, signals.listenerCount("uncaughtExceptionMonitor"));
      Assert.isTrue((await readFile(fixture.dataDirectory.runtimeLog, "utf8")).includes(" Error: The module notes threw.\n    at "));
    });
  }

  @TestMethod
  public runsAsAProgram(): Promise<void> {
    return RuntimeEntryTests.runAsync(async () => {
      const child = spawn(process.execPath, [RuntimeEntry.entryPath, "--data-dir"], {
        env: CoverageEnvironmentFixture.forChild(process.env),
        stdio: ["ignore", "ignore", "pipe"],
        windowsHide: true
      });
      let output = String.empty;
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => output += chunk);

      const [code] = await once(child, "exit");

      Assert.areEqual(2, code);
      Assert.areEqual(`ArgumentException: The argument --data-dir needs a value. (Parameter 'arguments')\n${RuntimeEntryTests.USAGE}\n`, output.replaceAll("\r\n", "\n"));
    });
  }

  @TestMethod
  public async settlesTheExitCodeARunEndsWith(): Promise<void> {
    const error = new PassThrough({ encoding: "utf8" });
    const exit: Pick<NodeJS.Process, "exitCode"> = { exitCode: undefined };

    await RuntimeEntry.settleAsync(Promise.resolve(3), error, exit);

    Assert.areEqual(3, exit.exitCode);
    Assert.areEqual(String.empty, RuntimeEntryTests.read(error));
  }

  @TestMethod
  public async writesARejectedRunAndExitsWithAFailure(): Promise<void> {
    const error = new PassThrough({ encoding: "utf8" });
    const exit: Pick<NodeJS.Process, "exitCode"> = { exitCode: undefined };

    await RuntimeEntry.settleAsync(Promise.reject(new RangeError("The run broke.")), error, exit);

    Assert.areEqual(1, exit.exitCode);
    Assert.isTrue(RuntimeEntryTests.read(error).startsWith("RangeError: The run broke.\n    at "));
  }

  @TestMethod
  public async exitsWithAFailureWhenARejectedRunsErrorCannotBeDescribed(): Promise<void> {
    const error = new PassThrough({ encoding: "utf8" });
    const exit: Pick<NodeJS.Process, "exitCode"> = { exitCode: undefined };

    await RuntimeEntry.settleAsync(Promise.reject(new UnreadableErrorFixture("unread")), error, exit);

    Assert.areEqual(1, exit.exitCode);
    Assert.areEqual("an error the runtime cannot describe\n", RuntimeEntryTests.read(error));
  }

  @TestMethod
  public async settlesWithAFailureWhenARejectedRunsErrorCannotBeWritten(): Promise<void> {
    const error = new PassThrough({ encoding: "utf8" });
    error.write = () => { throw new Error("The standard error cannot be written."); };
    const exit: Pick<NodeJS.Process, "exitCode"> = { exitCode: undefined };

    await RuntimeEntry.settleAsync(Promise.reject(new RangeError("The run broke.")), error, exit);

    Assert.areEqual(1, exit.exitCode);
  }

  private static endsWithATimerLeftAsync(limit: number, program: readonly string[]): Promise<void> {
    return RuntimeEntryTests.runAsync(async fixture => {
      const [code, lines] = await RuntimeEntryTests.endAsync(program, fixture);

      RuntimeEntryTests.verifyEnded(limit, code, lines);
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
    Assert.areEqual(RuntimeEntryTests.UNREACHED, lines[0]);
    Assert.isTrue(String(lines[1]).startsWith(`The runtime stopped, but its process still ran ${limit} ms later, so it was ended. Its exit code would have been 1. Still open: `), lines[1]);
    Assert.areEqual(process.platform === "win32" ? 1 : null, code);
  }

  private static async endAsync(program: readonly string[], fixture: RuntimeHostFixture): Promise<[unknown, readonly string[]]> {
    const child = spawn(process.execPath, [...program, "--data-dir", fixture.dataDirectory.root, "--idle-grace", "20", "--launch-timeout", "300"], {
      env: CoverageEnvironmentFixture.forChild(process.env),
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true
    });
    let output = String.empty;
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => output += chunk);
    const stopped = once(child.stderr, "data");
    const closed = once(child, "close");
    try {
      await RuntimeEntryTests.withinAsync(Promise.race([stopped, closed]), RuntimeEntryTests.STOP_LIMIT, "The runtime did not stop");
      const [code] = await RuntimeEntryTests.withinAsync(closed, RuntimeEntryTests.EXIT_LIMIT, "The stopped runtime's process did not end");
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

  private static restore(environment: NodeJS.ProcessEnv, level: string | undefined): void {
    if (Object.isUndefined(level))
      delete environment["NOLDOVA_DESKTOP_LOG_LEVEL"];
    else
      environment["NOLDOVA_DESKTOP_LOG_LEVEL"] = level;
  }

  private static read(stream: PassThrough): string {
    return String(stream.read(stream.readableLength) ?? String.empty);
  }

  private static waitForListenerAsync(emitter: EventEmitter, event: string): Promise<void> {
    return new Promise<void>(resolve => {
      const added = (name: string | symbol): void => {
        if (name !== event)
          return;
        emitter.off("newListener", added);
        resolve();
      };
      emitter.on("newListener", added);
    });
  }

  private static async runAsync(test: (fixture: RuntimeHostFixture, signals: EventEmitter, error: PassThrough) => Promise<void>): Promise<void> {
    await using fixture = await RuntimeHostFixture.createAsync();
    await test(fixture, new EventEmitter(), new PassThrough({ encoding: "utf8" }));
  }
}
