/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFileSync, writeSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inspect } from "node:util";

export class ProgramGate {
  public static readonly LIST: string = "outside-files.json";
  public static readonly REFUSED: number = 64;
  public static readonly ROLES: ReadonlyMap<string, string> = new Map([
    ["runtime", "node_modules/@noldova/desktop.runtime/services/runtime-entry.js"],
    ["terminal-host", "node_modules/@noldova/desktop.runtime/services/terminal-host/terminal-host-entry.js"],
    ["command-line", "node_modules/@noldova/desktop.cli/services/cli-entry.js"]
  ]);

  private static readonly ENCODING: BufferEncoding = "utf8";
  private static readonly BUILT_IN: string = "node:";
  private static readonly FILE: string = "file:";
  private static readonly PARENT: string = "..";
  private static readonly OUTSIDE: string = "app.asar.unpacked";
  private static readonly FIRST_ARGUMENT: number = 2;
  private static readonly FAILED: number = 1;
  private static readonly FAILURE_LENGTH: number = 8000;

  private readonly root: string;
  private readonly outside: string;

  public constructor(root: string, outside: string) {
    this.root = root;
    this.outside = outside;
  }

  public static async runAsync(running: Pick<NodeJS.Process, "argv" | "dlopen" | "execPath" | "exitCode" | "stderr"> & { exit(code: number): void }, root: string,
    loadAsync: (address: string) => Promise<unknown>): Promise<void> {
    try {
      await ProgramGate.startAsync(running, root, loadAsync);
    }
    catch (error) {
      try {
        writeSync(running.stderr.fd, `${inspect(error).slice(0, ProgramGate.FAILURE_LENGTH)}\n`);
      }
      finally {
        running.exit(ProgramGate.FAILED);
      }
    }
  }

  public static async startAsync(running: Pick<NodeJS.Process, "argv" | "dlopen" | "execPath" | "exitCode" | "stderr">, root: string,
    loadAsync: (address: string) => Promise<unknown>): Promise<Disposable | null> {
    const gate = new ProgramGate(root, path.join(path.dirname(running.execPath), ProgramGate.PARENT, ProgramGate.OUTSIDE));
    const [role = "", ...rest] = running.argv.slice(ProgramGate.FIRST_ARGUMENT);
    let script: string;
    try {
      script = gate.locateRole(role);
      gate.checkOutsideFiles();
    }
    catch (error) {
      running.stderr.write(`${String(error)}\n`);
      running.exitCode = ProgramGate.REFUSED;
      return null;
    }
    const guard = gate.guard(running);
    running.argv = [running.execPath, script, ...rest];
    try {
      await loadAsync(pathToFileURL(script).href);
    }
    catch (error) {
      guard[Symbol.dispose]();
      throw error;
    }
    return guard;
  }

  public locateRole(role: string): string {
    const script = ProgramGate.ROLES.get(role);
    if (script === undefined)
      throw new Error(`This program runs only as one of ${[...ProgramGate.ROLES.keys()].join(", ")}, not as "${role}".`);
    return path.join(this.root, script);
  }

  public checkOutsideFiles(): void {
    const files: unknown = JSON.parse(readFileSync(path.join(this.root, ProgramGate.LIST), ProgramGate.ENCODING));
    if (!Array.isArray(files))
      throw new Error(`${ProgramGate.LIST} lists no files.`);
    for (const file of files)
      this.locateOutside(path.join(this.root, String(file)));
  }

  public guard(running: Pick<NodeJS.Process, "dlopen">): Disposable {
    const original = running.dlopen;
    const load = original.bind(running);
    running.dlopen = (module, file, ...flags) => load(module, this.locateOutside(file), ...flags);
    const hooks = registerHooks({
      resolve: (specifier, context, next) => {
        const found = next(specifier, context);
        this.requireInside(found.url);
        return found;
      }
    });
    return {
      [Symbol.dispose]: () => {
        hooks.deregister();
        running.dlopen = original;
      }
    };
  }

  public requireInside(url: string): void {
    if (!url.startsWith(ProgramGate.BUILT_IN) && !(url.startsWith(ProgramGate.FILE) && this.holds(fileURLToPath(url))))
      throw new Error(`${url} is no file of this program.`);
  }

  public locateOutside(file: string): string {
    const inside = path.resolve(file.replace(/^\\\\\?\\/u, ""));
    if (!this.holds(inside))
      throw new Error(`${file} is no file of this program.`);
    const outside = path.join(this.outside, path.relative(this.root, inside));
    if (!readFileSync(outside).equals(readFileSync(inside)))
      throw new Error(`${outside} is not the file this program was built with.`);
    return outside;
  }

  private holds(file: string): boolean {
    return file.startsWith(`${this.root}${path.sep}`);
  }
}
