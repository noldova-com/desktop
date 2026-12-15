/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeSync } from "node:fs";
import path from "node:path";

import "@noldova/context.core";

import { CommandOutcomeFixture } from "./command-outcome.fixture.js";

export class DiskImageStallFixture implements Disposable {
  private static readonly EXIT_EVENT: string = "exit";
  private static readonly STANDARD_ERROR: number = 2;
  private static readonly READ_LIMIT_MILLISECONDS: number = 5_000;
  private static readonly SAMPLE_SECONDS: string = "1";
  private static readonly SAMPLE_FOLDER_PREFIX: string = "/tmp/image-stall-";
  private static readonly SAMPLE_FILE: string = "sample.txt";
  private static readonly SUDO_REFUSAL: string = "sudo:";
  private static readonly IMAGE_TOOL: string = "/usr/bin/hdiutil";
  private static readonly SAMPLING_TOOLS: readonly string[] = ["/usr/bin/sudo", "/usr/bin/sample"];
  private static readonly SAMPLED_PROCESSES: readonly string[] = ["hdiutil", "diskimagesiond", "diskimages-helper", "hdiejectd", "diskarbitrationd"];
  private static readonly CALL_GRAPH_LINES: number = 120;
  private static readonly CALL_GRAPH_START: string = "Call graph:";
  private static readonly CALL_GRAPH_END: RegExp = /^(Total number in stack|Binary Images:)/u;
  private static readonly HOLDER_PROCESS: RegExp = /diskimage|mds|mdworker|fseventsd|fsck|diskarbitration|hdiutil|diskutil|xprotect|syspolicyd/iu;

  private readonly mountPoint: string;
  private readonly commands: AbortController = new AbortController();
  private readonly onExit: () => void = () => this.end();

  public constructor(mountPoint: string) {
    this.mountPoint = mountPoint;
    process.once(DiskImageStallFixture.EXIT_EVENT, this.onExit);
  }

  public static selectHolders(listing: string): string {
    const rows = listing.split("\n");
    const fields = (row: string): readonly string[] => row.trim().split(/\s+/u);
    const matched = rows.filter(t => DiskImageStallFixture.HOLDER_PROCESS.test(t));
    const parents = new Set(matched.map(t => fields(t)[1]));
    return rows.filter(t => matched.includes(t) || parents.has(fields(t)[0])).join("\n");
  }

  private static selectChildren(listing: string, parent: string): readonly string[] {
    const rows = listing.split("\n").map(t => t.trim().split(/\s+/u));
    const parents = new Set(rows.filter(t => t[5] === parent).map(t => t[0]));
    return rows.filter(t => parents.has(t[1]) && !DiskImageStallFixture.SAMPLING_TOOLS.includes(t[5] ?? String.empty)).map(t => t[0] ?? String.empty);
  }

  private static callGraph(report: string): string {
    const lines = report.split("\n");
    const from = lines.slice(Math.max(0, lines.findIndex(t => t.startsWith(DiskImageStallFixture.CALL_GRAPH_START))));
    const end = from.findIndex(t => DiskImageStallFixture.CALL_GRAPH_END.test(t));
    return from.slice(0, end < 0 ? from.length : end).slice(0, DiskImageStallFixture.CALL_GRAPH_LINES).join("\n");
  }

  private static run(file: string, commandArguments: readonly string[]): CommandOutcomeFixture {
    const result = spawnSync(file, commandArguments, { encoding: "utf8", timeout: DiskImageStallFixture.READ_LIMIT_MILLISECONDS, killSignal: "SIGKILL" });
    return new CommandOutcomeFixture(result.status, result.stdout, `exit ${String(result.status)}, signal ${String(result.signal)}\n${result.stdout}${result.stderr}`);
  }

  private static sample(name: string): string {
    const folder = mkdtempSync(DiskImageStallFixture.SAMPLE_FOLDER_PREFIX);
    try {
      const file = path.join(folder, DiskImageStallFixture.SAMPLE_FILE);
      const sampling = ["/usr/bin/sample", name, DiskImageStallFixture.SAMPLE_SECONDS, "-mayDie", "-file", file];
      const asRoot = DiskImageStallFixture.run("/usr/bin/sudo", ["-n", ...sampling]);
      const sampled = asRoot.text.includes(DiskImageStallFixture.SUDO_REFUSAL) ? DiskImageStallFixture.run("/usr/bin/sample", sampling.slice(1)) : asRoot;
      return `sample ${name}:${sampled.status === 0 && existsSync(file) ? `\n${DiskImageStallFixture.callGraph(readFileSync(file, "utf8"))}` : ` ${sampled.text}`}`;
    }
    finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }

  private static read(): string {
    const processes = DiskImageStallFixture.run("/bin/ps", ["-axww", "-o", "pid,ppid,etime,stat,%cpu,command"]);
    const helpers = processes.status === 0 ? DiskImageStallFixture.selectChildren(processes.output, DiskImageStallFixture.IMAGE_TOOL) : [];
    const samples = [...DiskImageStallFixture.SAMPLED_PROCESSES, ...helpers].map(t => DiskImageStallFixture.sample(t));
    return ["The disk image processes at the test's limit:", processes.status === 0 ? DiskImageStallFixture.selectHolders(processes.output) : `ps: ${processes.text}`, ...samples, String.empty].join("\n");
  }

  public get signal(): AbortSignal {
    return this.commands.signal;
  }

  public [Symbol.dispose](): void {
    process.off(DiskImageStallFixture.EXIT_EVENT, this.onExit);
  }

  private end(): void {
    try {
      writeSync(DiskImageStallFixture.STANDARD_ERROR, DiskImageStallFixture.read());
    }
    finally {
      this.commands.abort();
      this.detach();
    }
  }

  private detach(): void {
    if (!existsSync(this.mountPoint) || statSync(this.mountPoint).dev === statSync(path.dirname(this.mountPoint)).dev)
      return;
    const detached = DiskImageStallFixture.run(DiskImageStallFixture.IMAGE_TOOL, ["detach", "-force", this.mountPoint]);
    if (detached.status !== 0)
      writeSync(DiskImageStallFixture.STANDARD_ERROR, `hdiutil could not detach ${this.mountPoint}: ${detached.text}\n`);
  }
}
