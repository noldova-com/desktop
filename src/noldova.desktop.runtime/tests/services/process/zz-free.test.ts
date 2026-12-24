/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import * as pty from "node-pty";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { PseudoTerminalRequest } from "@noldova/desktop.runtime";

import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { ProcessSupervisorFixture } from "../../fixtures/process-supervisor.fixture.js";
import { ProgramFixture } from "../../fixtures/program.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class FreeProbeTests {
  @TestMethod
  @PlatformFixture.windowsOnly()
  @TestData("compiler", "Add-Type -Namespace W -Name K -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern bool FreeConsole();'; $k = [W.K]")
  @TestData("emitted", "$a = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object Reflection.AssemblyName 'K'), 'Run'); $t = $a.DefineDynamicModule('K').DefineType('K', 'Public'); $m = $t.DefinePInvokeMethod('FreeConsole', 'kernel32.dll', 'Public, Static, PinvokeImpl', 'Standard', [bool], [Type]::EmptyTypes, 'Winapi', 'Auto'); $m.SetImplementationFlags('PreserveSig'); $k = $t.CreateType()")
  public async probes(name: string, load: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const cmd = path.join(ProcessSupervisorFixture.SYSTEM_ROOT, "System32", "cmd.exe");
    const environment = Object.fromEntries(Object.entries(process.env).filter((u): u is [string, string] => u[1] !== undefined));
    await writeFile(path.join(folder.path, "free.ps1"), `
      function Say($t) { Add-Content -Path steps.txt -Value "$([DateTimeOffset]::Now.ToUnixTimeMilliseconds()) $t" }
      Say "started $PID $env:PROCESSOR_ARCHITECTURE $($PSVersionTable.PSVersion) $($ExecutionContext.SessionState.LanguageMode)"
      try { ${load}; Say 'loaded'; Say "freed $($k::FreeConsole())" } catch { Say "failed $_" }
      Say 'done'
      Start-Sleep -Seconds 4`);
    const terminal = await ProcessSupervisorFixture.create(settings).startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE,
      new PseudoTerminalRequest(pty, cmd, [], folder.path, 80, 24, { ...environment, TEMP: folder.path, TMP: folder.path }, { commandLine: "/d /q /k" }));
    let text = "";
    terminal.onOutput(t => {
      text += t;
      if (t.includes("\u001b[c") && !terminal.hasExited)
        terminal.write("\u001b[?1;2c");
    });
    const steps = path.join(folder.path, "steps.txt");
    const read = async (): Promise<string> => existsSync(steps) ? await readFile(steps, "utf8").catch(() => "") : "";
    await WaitFixture.untilAsync(() => text.includes(">"), 10_000);
    const asked = Date.now();
    terminal.write(`"${cmd}" /d /q /c start "" /b powershell -NoProfile -ExecutionPolicy Bypass -File free.ps1\r`);
    await WaitFixture.untilAsync(async () => (await read()).includes("done"), 25_000);
    const seen = await read();
    await terminal.stopAsync();
    const id = Number(/started (\d+)/u.exec(seen)?.[1] ?? 0);
    if (id > 0)
      await ProgramFixture.waitForEndAsync(id, 8_000);
    process.stderr.write(`PROBE [${name}] ${process.arch} ${seen.trim().split(/\r?\n/u).map(t => t.replace(/^\d+/u, u => `+${Number(u) - asked}`)).join(" | ")} || ${JSON.stringify(text.slice(-300))}\n`);
    Assert.isTrue(true);
  }
}
