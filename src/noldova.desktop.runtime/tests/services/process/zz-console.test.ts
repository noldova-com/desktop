/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createRequire } from "node:module";
import * as pty from "node-pty";

import path from "node:path";
import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { PseudoTerminalRequest } from "@noldova/desktop.runtime";

import { NativeAddon } from "../../../src/services/native/native-addon.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { ProcessSupervisorFixture } from "../../fixtures/process-supervisor.fixture.js";
import { ProgramFixture } from "../../fixtures/program.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class ConsoleProbeTests {
  @TestMethod
  @PlatformFixture.windowsOnly()
  public async probes(): Promise<void> {
    const api = createRequire(import.meta.url)(NativeAddon.locate("windows-process.node"));
    const cmd = path.join(ProcessSupervisorFixture.SYSTEM_ROOT, "System32", "cmd.exe");
    const environment = Object.fromEntries(Object.entries(process.env).filter((u): u is [string, string] => u[1] !== undefined));
    const say = (t: string): void => void process.stderr.write(`PROBE ${t}\n`);
    const show = (title: string, from: bigint): void => {
      const rows: any[] = api.listProcessTimes();
      say(title);
      for (const [id, parent, created] of rows) {
        if (created < from)
          continue;
        const handle = api.openProcess(id, 0x1000);
        if (typeof handle === "number") {
          say(`  ${id} parent ${parent} not opened: ${handle}`);
          continue;
        }
        say(`  ${id} parent ${parent} host ${api.readConsoleHost(handle)} ${path.win32.basename(String(api.readImagePath(handle)))}`);
        api.closeHandle(handle);
      }
    };
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const self = api.openProcess(process.pid, 0x1000);
    say(`runtime ${process.pid} host ${api.readConsoleHost(self)}`);
    const from: bigint = BigInt(Date.now() + 11_644_473_600_000) * 10_000n;
    const terminal = await ProcessSupervisorFixture.create(settings).startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE,
      new PseudoTerminalRequest(pty, cmd, [], folder.path, 80, 24, environment, { commandLine: "/d /q /k" }));
    const early = api.openProcess(terminal.processId, 0x1000);
    say(`terminal ${terminal.processId} host at once ${api.readConsoleHost(early)}`);
    let text = "";
    terminal.onOutput(t => {
      text += t;
      if (t.includes("\u001b[c") && !terminal.hasExited)
        terminal.write("\u001b[?1;2c");
    });
    await WaitFixture.untilAsync(() => text.includes(">"), 10_000);
    terminal.write(`start "" /min "${cmd}" /d /q /k\r`);
    terminal.write(`start "" /b "${process.execPath}" "${ProgramFixture.file}" forever\r`);
    terminal.write("start \"\" charmap.exe\r");
    terminal.write(`"${process.execPath}" -e "const c=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{windowsHide:true,detached:true,stdio:'ignore'});c.unref();console.log('hidden='+c.pid);setTimeout(()=>{},300)"\r`);
    await new Promise(resolve => setTimeout(resolve, 2_500));
    terminal.write(`"${cmd}" /d /q /k\r`);
    terminal.write(`"${process.execPath}" "${ProgramFixture.file}" wait\r`);
    await WaitFixture.untilAsync(() => text.includes("ready"), 10_000);
    show("before the stop", from);
    const own = new Map<number, bigint>();
    const listed: any[] = api.listProcessTimes();
    const known = new Set<number>([terminal.processId, Number(/hidden=(\d+)/u.exec(text)?.[1] ?? 0)]);
    for (let size = 0; size !== known.size;) {
      size = known.size;
      for (const [id, parent, created] of listed)
        if (created >= from && known.has(parent))
          known.add(id);
    }
    for (const [id, , created] of listed)
      if (known.has(id) && created >= from)
        own.set(id, created);
    await terminal.stopAsync();
    say(`terminal after its end: exited ${api.hasExited(api.openProcess(process.pid, 0x101000))}, host ${api.readConsoleHost(early)}`);
    show("after the stop", from);
    const rows: any[] = api.listProcessTimes();
    for (const [id, , created] of rows)
      if (own.get(id) === created)
        ProgramFixture.endIfRunning(id);
    Assert.isTrue(true);
  }
}
