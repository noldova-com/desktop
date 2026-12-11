/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";

import "@noldova/context.core";

import { Resources } from "../resources.ts";
import { CommandFakesFixture } from "./fixtures/command-fakes.fixture.ts";
import { SessionBusRun } from "./fixtures/session-bus-run.ts";
import { TrayHostRun } from "./fixtures/tray-host-run.ts";

const IS_POSIX = process.platform !== "win32";
const LIVE_BUS = "trap 'echo stopped >> \"$FAKES/bus.log\"; exit 0' TERM; echo $$ > \"$FAKES/bus.pid\"; echo unix:path=/tmp/fake-bus >&3; while :; do sleep 0.1; done";
const SILENT_BUS = "echo $$ > \"$FAKES/bus.pid\"; while :; do sleep 0.1; done";
const DEAF_BUS = "trap '' TERM; echo $$ > \"$FAKES/bus.pid\"; echo unix:path=/tmp/fake-bus >&3; while :; do sleep 0.1; done";
const WATCHED_BUS = "trap 'exit 0' TERM; echo $$ > \"$FAKES/bus.pid\"; while [ ! -e \"$FAKES/watchdog\" ]; do /bin/sleep 0.1; done; echo unix:path=/tmp/fake-bus >&3; while :; do /bin/sleep 0.1; done";
const WATCHDOG_SLEEP = "if [ \"$1\" = 7 ]; then echo watchdog; echo watchdog >&2; : > \"$FAKES/watchdog\"; fi; exec /bin/sleep \"$@\"";

async function runAsync(bus: string, command: string, startSeconds?: string, commands: Readonly<Record<string, string>> = {}): Promise<SessionBusRun> {
  await using fakes = await CommandFakesFixture.createAsync({ ...commands, "dbus-daemon": bus });
  const child = spawn(Resources.uiWorkflowsCiSessionBus, [...Resources.uiWorkflowsCiSessionBusArguments, "sh", "-c", command], {
    env: { ...process.env, PATH: `${fakes.bin}${path.delimiter}${process.env["PATH"] ?? ""}`, FAKES: fakes.folder, ...(Object.isUndefined(startSeconds) ? {} : { NOLDOVA_SESSION_BUS_START_SECONDS: startSeconds }) }
  });
  let output = "";
  let errors = "";
  child.stdout.on("data", (t: Buffer) => output += t.toString());
  child.stderr.on("data", (t: Buffer) => errors += t.toString());
  const status = await new Promise<number | null>(resolve => child.once("close", resolve));
  const busProcess = await readFile(path.join(fakes.folder, "bus.pid"), "utf8").then(t => Number(t.trim()), () => null);
  const busLog = await readFile(path.join(fakes.folder, "bus.log"), "utf8").catch(() => "");
  return new SessionBusRun(status, output, errors, await fakes.readCallsAsync(), busProcess, busLog);
}

const HOST_SCRIPT = "/tmp/tray-host.py";
const GIO_CHECK = "python3 -c import gi; gi.require_version(\"Gio\", \"2.0\"); from gi.repository import Gio";
const OWNED = "The tray host owns org.kde.StatusNotifierWatcher and org.freedesktop.Notifications on the session bus.\n";
const WAITS = ["gdbus wait --session --timeout 5 org.kde.StatusNotifierWatcher", "gdbus wait --session --timeout 5 org.freedesktop.Notifications"];
const HOST = "if [ \"$1\" = -c ]; then exit \"${GIO:-0}\"; fi; trap 'echo stopped >> \"$FAKES/host.log\"; exit 0' TERM; echo $$ > \"$FAKES/host.pid\"; "
  + "while :; do sleep 0.1; done";
const HOST_STARTED = "while [ ! -s \"$FAKES/host.pid\" ]; do sleep 0.05; done; ";

async function runTrayHostAsync(gdbus: string, command: string, gio: string = "0"): Promise<TrayHostRun> {
  await using fakes = await CommandFakesFixture.createAsync({ python3: HOST, gdbus });
  const child = spawn(Resources.uiWorkflowsCiSessionBus, [...Resources.uiWorkflowsCiTrayHostArguments, HOST_SCRIPT, "sh", "-c", command], {
    env: { ...process.env, PATH: `${fakes.bin}${path.delimiter}${process.env["PATH"] ?? ""}`, FAKES: fakes.folder, GIO: gio }
  });
  let output = "";
  let errors = "";
  child.stdout.on("data", (t: Buffer) => output += t.toString());
  child.stderr.on("data", (t: Buffer) => errors += t.toString());
  const status = await new Promise<number | null>(resolve => child.once("close", resolve));
  const hostProcess = await readFile(path.join(fakes.folder, "host.pid"), "utf8").then(t => Number(t.trim()), () => null);
  const hostLog = await readFile(path.join(fakes.folder, "host.log"), "utf8").catch(() => "");
  return new TrayHostRun(status, output, errors, await fakes.readCallsAsync(), hostProcess, hostLog);
}

function isRunning(processId: number | null): boolean {
  assert.ok(processId !== null && Number.isSafeInteger(processId) && processId > 0, `No process id was written: ${String(processId)}`);
  try {
    process.kill(processId, 0);
    return true;
  }
  catch {
    return false;
  }
}

describe("test:ui:ci's session bus", { skip: !IS_POSIX }, () => {
  it("runs the specs on a bus of their own and ends and waits for it before returning their exit code", async () => {
    const result = await runAsync(LIVE_BUS, "echo \"$DBUS_SESSION_BUS_ADDRESS\"; exit 3");

    assert.equal(result.status, 3);
    assert.equal(result.output, "unix:path=/tmp/fake-bus\n");
    assert.deepEqual(result.calls, ["dbus-daemon --session --nofork --print-address=3"]);
    assert.equal(result.busLog, "stopped\n");
    assert.notEqual(result.busProcess, null);
    assert.equal(isRunning(result.busProcess), false);
  });

  it("kills a bus that still runs five seconds after it was asked to stop", { timeout: 20_000 }, async () => {
    const result = await runAsync(DEAF_BUS, "exit 0");

    assert.equal(result.status, 0);
    assert.notEqual(result.busProcess, null);
    assert.equal(isRunning(result.busProcess), false);
  });

  it("fails without running the specs, and leaves no bus, when the bus prints no address within the start limit", { timeout: 5_000 }, async () => {
    const result = await runAsync(SILENT_BUS, "echo ran", "1");

    assert.equal(result.status, 1);
    assert.equal(result.output, "");
    assert.equal(result.errors, "The session bus did not start.\n");
    assert.notEqual(result.busProcess, null);
    assert.equal(isRunning(result.busProcess), false);
  });

  it("gives the start limit's watchdog none of the specs' output, so a watchdog stopped before its trap leaves nothing that holds the run open", async () => {
    const result = await runAsync(WATCHED_BUS, "exit 0", "7", { sleep: WATCHDOG_SLEEP });

    assert.equal(result.status, 0);
    assert.equal(result.output, "");
    assert.equal(result.errors, "");
  });

  it("fails without running the specs when the bus does not start", async () => {
    const result = await runAsync("exit 1", "echo ran");

    assert.equal(result.status, 1);
    assert.equal(result.output, "");
    assert.equal(result.errors, "The session bus did not start.\n");
  });
});

describe("test:ui:ci's tray host", { skip: !IS_POSIX }, () => {
  it("starts the tray host, says once it owns both names, and runs the specs, then stops the host before returning their exit code", async () => {
    const result = await runTrayHostAsync(`${HOST_STARTED}exit 0`, "echo ran; exit 3");

    assert.equal(result.status, 3);
    assert.equal(result.output, `${OWNED}ran\n`);
    assert.equal(result.errors, "");
    assert.equal(result.calls[0], GIO_CHECK);
    assert.deepEqual(result.calls.slice(1).toSorted(), [`python3 ${HOST_SCRIPT}`, ...WAITS].toSorted());
    assert.equal(result.hostLog, "stopped\n");
    assert.notEqual(result.hostProcess, null);
    assert.equal(isRunning(result.hostProcess), false);
  });

  it("fails without running the specs, and stops the host, when the host doesn't take both names within 5 seconds each", async () => {
    const result = await runTrayHostAsync(`${HOST_STARTED}exit 1`, "echo ran");

    assert.equal(result.status, 1);
    assert.equal(result.output, "");
    assert.equal(result.errors,
      "The tray host did not take org.kde.StatusNotifierWatcher and org.freedesktop.Notifications on the session bus within 5 seconds each.\n");
    assert.equal(result.hostLog, "stopped\n");
    assert.equal(isRunning(result.hostProcess), false);
  });

  it("fails naming python3-gi, without starting the host or running the specs, when python3 has no Gio", async () => {
    const result = await runTrayHostAsync("exit 0", "echo ran", "1");

    assert.equal(result.status, 1);
    assert.equal(result.output, "");
    assert.equal(result.errors, "The tray host needs python3 with GObject's Gio, which the python3-gi package gives.\n");
    assert.deepEqual(result.calls, [GIO_CHECK]);
    assert.equal(result.hostProcess, null);
  });
});
