/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";
import * as pty from "node-pty";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { HeldTerminalMethods } from "../../../src/models/held-terminal-methods.js";
import { HeldTerminalName } from "../../../src/models/held-terminal-name.js";
import { HeldTerminalStart } from "../../../src/models/held-terminal-start.js";
import { LibraryCopy } from "../../../src/models/library-copy.js";
import { ProcessSettings } from "../../../src/models/process-settings.js";
import { RequestContext } from "../../../src/models/request-context.js";
import { MethodRegistry } from "../../../src/services/registry/method-registry.js";
import { HeldTerminalEnder } from "../../../src/services/terminal-host/held-terminal-ender.js";
import { HeldTerminals } from "../../../src/services/terminal-host/held-terminals.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { ProcessSupervisorFixture } from "../../fixtures/process-supervisor.fixture.js";
import { ProgramFixture } from "../../fixtures/program.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class HeldTerminalProgramsTests {
  private static readonly LIMITS: ProcessSettings = new ProcessSettings(300, 2_000);
  private static readonly NAME: HeldTerminalName = new HeldTerminalName("notes", "shell-1");
  private static readonly OUTLIVE: string = `
    process.on("SIGHUP", () => undefined);
    console.log("launched=" + process.ppid + " " + process.pid + "; started=" + process.pid + ".");
    setInterval(() => process.uptime() > 60 && process.exit(), 1000);`;
  private static readonly LAUNCHER: string = `
    require("node:child_process").spawn(process.execPath, ["outlive.cjs"], { stdio: "inherit" });
    setInterval(() => process.uptime() > 60 && process.exit(), 1000);`;

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async endsAProgramThatOutlivesTheShellOfAnEndedLastingTerminal(endsAll: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await writeFile(path.join(folder.path, "outlive.cjs"), HeldTerminalProgramsTests.OUTLIVE);
    await writeFile(path.join(folder.path, "launcher.cjs"), HeldTerminalProgramsTests.LAUNCHER);
    const diagnostics = new TextOutputFixture();
    const terminals = new HeldTerminals({ acquireAsync: () => Promise.resolve(new LibraryCopy(folder.path, pty)), releaseAsync: () => Promise.resolve() },
      process.platform, () => true, () => undefined, HeldTerminalEnder.create(process.platform, HeldTerminalProgramsTests.LIMITS, diagnostics));
    const registry = new MethodRegistry();
    terminals.register(registry);
    const environment = Object.fromEntries(Object.entries(process.env).flatMap(([t, u]) => Object.isUndefined(u) ? [] : [[t, u]]));
    const shell = await terminals.startAsync(new HeldTerminalStart(HeldTerminalProgramsTests.NAME, "file:///unused", process.execPath, ["launcher.cjs"], null, 200, 24,
      folder.path, environment, false), 1);
    const output = (): string => terminals.attach(HeldTerminalProgramsTests.NAME, 1).replay.text;
    await ProcessSupervisorFixture.waitForAsync(() => /started=\d+\./u.test(output()), output, 10_000);
    const text = output();
    const [, program] = ProgramFixture.readLaunched(text);
    try {
      if (endsAll)
        await terminals.endAllAsync();
      else
        await registry.find(HeldTerminalMethods.forget)?.handleAsync(new RequestContext("runtime", HeldTerminalProgramsTests.NAME.toJson(), new AbortController().signal, 1));

      Assert.isTrue(await ProgramFixture.waitForEndAsync(shell, Number.POSITIVE_INFINITY), `The shell still runs. ${diagnostics.text}`);
      Assert.isTrue(await ProgramFixture.waitForEndAsync(program, Number.POSITIVE_INFINITY), `The program outlived its terminal. ${diagnostics.text}`);
    }
    finally {
      await ProgramFixture.endLaunchedAsync(text);
    }
  }
}
