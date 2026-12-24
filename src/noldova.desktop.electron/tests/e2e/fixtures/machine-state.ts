/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { availableParallelism, freemem, loadavg, totalmem } from "node:os";
import path from "node:path";

import "@noldova/context.core";
import type { TestInfo } from "@playwright/test";

import { WaitTimedOutException } from "../exceptions/wait-timed-out.exception.ts";
import { ErrorCodeFixture } from "./error-code.fixture.ts";

export class MachineState {
  public static readonly FILE: string = "machine.txt";
  public static readonly HEADER: string = "pid, parent, processor %, processor time, age, memory in MB, name";
  private static readonly LIMIT: number = 10_000;
  private static readonly PROGRAMS: number = 10;
  private static readonly PS: string = "ps";
  private static readonly PS_ARGUMENTS: readonly string[] = ["-A", "-o", "pid=,ppid=,pcpu=,time=,etime=,rss=,ucomm="];
  private static readonly PS_LINE: RegExp = /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\S+)\s+(\S+)\s+(\d+)\s+(.*?)\s*$/u;
  private static readonly KERNEL_THREADS: string = "2";
  private static readonly BUFFER: number = 64 * 1024 * 1024;
  private static readonly KILOBYTES: number = 1024;
  private static readonly MEGABYTES: number = 1024 * 1024;

  public static async attachAsync(testInfo: TestInfo): Promise<void> {
    if (process.platform === "win32")
      return;
    const body = await MachineState.readAsync();
    await testInfo.attach(MachineState.FILE, { body, contentType: "text/plain" });
    process.stdout.write(`the machine after the test failed:\n${body}\n`);
  }

  public static async readAsync(ps: string = MachineState.PS, limit: number = MachineState.LIMIT): Promise<string> {
    const [swap, programs] = await Promise.all([MachineState.swapAsync(limit), MachineState.programsAsync(ps, limit)]);
    return [
      `load averages: ${loadavg().map(t => t.toFixed(2)).join(", ")} on ${availableParallelism()} processors`,
      `memory: ${MachineState.megabytes(freemem())} MB free of ${MachineState.megabytes(totalmem())} MB`,
      `swap: ${swap}`,
      `busiest programs (${MachineState.HEADER}):`,
      programs
    ].join("\n");
  }

  public static busiestOf(listing: string, platform: NodeJS.Platform = process.platform): string {
    return listing.split("\n").map(t => MachineState.PS_LINE.exec(t)).filter(t => !Object.isNull(t))
      .sort((a, b) => Number(b[3]) - Number(a[3])).slice(0, MachineState.PROGRAMS)
      .map(([, pid, parent, share, time, age, memory, name]) =>
        [pid, parent, share, time, age, Math.round(Number(memory) / MachineState.KILOBYTES),
          MachineState.nameOf(name ?? String.empty, platform === "linux" && [pid, parent].includes(MachineState.KERNEL_THREADS), platform)].join(" "))
      .join("\n");
  }

  private static nameOf(name: string, isKernelThread: boolean, platform: NodeJS.Platform): string {
    const shown = platform === "darwin" ? name : name.split(" ")[0] ?? String.empty;
    return isKernelThread ? shown : path.posix.basename(shown);
  }

  private static async programsAsync(ps: string, limit: number): Promise<string> {
    try {
      return MachineState.busiestOf(await MachineState.outputAsync(ps, MachineState.PS_ARGUMENTS, limit));
    }
    catch (error: unknown) {
      return MachineState.unreadOf(error);
    }
  }

  private static async swapAsync(limit: number): Promise<string> {
    try {
      const read = process.platform === "darwin"
        ? await MachineState.outputAsync("sysctl", ["vm.swapusage", "kern.memorystatus_vm_pressure_level"], limit)
        : await MachineState.outputAsync("grep", ["Swap", "/proc/meminfo"], limit);
      return read.trim().split("\n").map(t => t.replace(/\s+/gu, " ")).join("; ");
    }
    catch (error: unknown) {
      return MachineState.unreadOf(error);
    }
  }

  private static outputAsync(command: string, args: readonly string[], limit: number): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const child = execFile(command, args, { encoding: "utf8", env: { ...process.env, LC_ALL: "C" }, maxBuffer: MachineState.BUFFER }, (error, stdout) => {
        clearTimeout(timer);
        if (Object.isNull(error))
          resolve(stdout);
        else
          reject(error);
      });
      const timer = setTimeout(() => {
        reject(new WaitTimedOutException(`the output of ${path.basename(command)}`, limit));
        child.kill("SIGKILL");
        child.stdout?.destroy();
        child.stderr?.destroy();
        child.unref();
      }, limit);
    });
  }

  private static unreadOf(error: unknown): string {
    return `not read: ${ErrorCodeFixture.messageOf(error).trim()}`;
  }

  private static megabytes(bytes: number): number {
    return Math.round(bytes / MachineState.MEGABYTES);
  }
}
