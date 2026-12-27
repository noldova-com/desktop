/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { FolderCreation } from "../../../src/noldova.desktop.build/src/services/files/folder-creation.ts";

export class StepCommandsFixture implements AsyncDisposable {
  public readonly folder: string;
  public readonly bin: string;
  public readonly functions: string;
  private readonly calls: string;
  private readonly programs: string;

  private constructor(folder: string) {
    this.folder = folder;
    this.bin = path.join(folder, "bin");
    this.functions = StepCommandsFixture.toShell(path.join(folder, "functions.sh"));
    this.calls = path.join(folder, "calls.txt");
    this.programs = path.join(folder, "programs.txt");
  }

  public static async createAsync(commands: Readonly<Record<string, string>>, programs: readonly string[] = []): Promise<StepCommandsFixture> {
    const fakes = new StepCommandsFixture(await FolderCreation.createTemporaryAsync("step-commands-"));
    await mkdir(fakes.bin);
    await writeFile(fakes.calls, "");
    await writeFile(fakes.programs, "");
    await writeFile(fakes.functions, [
      ...Object.entries(commands).map(([name, body]) =>
        `${name}() {\nprintf '%s\\n' "${name} $*" >> "${StepCommandsFixture.toShell(fakes.calls)}"\n${body}\n}`),
      ...StepCommandsFixture.formatPrograms(programs, fakes.programs, fakes.bin),
      ""
    ].join("\n"));
    return fakes;
  }

  public static formatPrograms(programs: readonly string[], starts: string, bin: string): readonly string[] {
    return [
      "KEPT_PATH=$PATH",
      `PATH="${StepCommandsFixture.toShell(bin)}"`,
      ...programs.map(t => `${t}() { echo ${t} >> "${StepCommandsFixture.toShell(starts)}"; PATH="$KEPT_PATH" command ${t} "$@"; }`)
    ];
  }

  public static toShell(file: string): string {
    return file.split(path.sep).join("/");
  }

  public static quote(text: string): string {
    return `$'${text.replaceAll("\\", "\\\\").replaceAll("'", "\\'").replaceAll("\r", "\\r").replaceAll("\n", "\\n")}'`;
  }

  public async readCallsAsync(): Promise<readonly string[]> {
    return (await readFile(this.calls, "utf8")).split("\n").filter(t => t.length > 0);
  }

  public async readProgramsAsync(): Promise<readonly string[]> {
    return (await readFile(this.programs, "utf8")).split("\n").filter(t => t.length > 0);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await rm(this.folder, { recursive: true, force: true });
  }
}
