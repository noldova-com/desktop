/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { FolderCreation } from "../../../../src/noldova.desktop.build/src/services/files/folder-creation.ts";

export class AngularTestFoldersFixture {
  public static readonly LOGGED: string = "vite:deps,vitest:browser:pool,vitest:browser:api,vitest:browser:playwright";

  public static readonly STAND_IN: string = [
    "const { writeFileSync } = require(\"node:fs\");",
    "const report = process.argv[process.argv.indexOf(\"--output-file\") + 1];",
    "writeFileSync(report, JSON.stringify({ testResults: [] }));",
    "process.stderr.write(JSON.stringify([process.env.DEBUG ?? null, process.env.NOLDOVA_TEST_RETRY ?? null]));"
  ].join("\n");

  private readonly folders: string[] = [];

  public static unasked(exitCodes: readonly number[]): string {
    return [
      "const { appendFileSync, existsSync, readFileSync, writeFileSync } = require(\"node:fs\");",
      "const path = require(\"node:path\");",
      "const counter = path.join(process.cwd(), \"runs.txt\");",
      "const run = existsSync(counter) ? readFileSync(counter, \"utf8\").length : 0;",
      "appendFileSync(counter, \"x\");",
      `const code = ${JSON.stringify(exitCodes)}[run];`,
      "if (code === 0) writeFileSync(process.argv[process.argv.indexOf(\"--output-file\") + 1], JSON.stringify({ testResults: [] }));",
      "process.exit(code);"
    ].join("\n");
  }

  public static browserEvents(lines: readonly string[], exitCode: number, isReporting: boolean): string {
    return [
      "const { writeFileSync } = require(\"node:fs\");",
      `if (${String(isReporting)}) writeFileSync(process.argv[process.argv.indexOf("--output-file") + 1], JSON.stringify({ testResults: [] }));`,
      `process.stderr.write(${JSON.stringify(lines.join("\r\n"))} + "\\r\\n", () => process.exit(${String(exitCode)}));`
    ].join("\n");
  }

  public static multiLineEvent(): string {
    return [
      "const { writeFileSync } = require(\"node:fs\");",
      "const { inspect } = require(\"node:util\");",
      "const options = {};",
      "for (const key of Object.keys(process.env).filter(t => /^debug_/i.test(t))) {",
      "  const value = process.env[key];",
      "  options[key.slice(6).toLowerCase().replace(/_([a-z])/g, (_, k) => k.toUpperCase())] = value === \"true\" ? true : Number(value);",
      "}",
      "const task = { filepath: \"/home/runner/work/desktop/desktop/src/noldova.desktop.window/tests/app/a.spec.ts\", testLocations: undefined, testNamePattern: undefined,",
      "  testIds: undefined, testTagsFilter: undefined, fileTags: [], pool: { browser: { page: { orchestrator: { session: \"one\" } } } } };",
      "writeFileSync(process.argv[process.argv.indexOf(\"--output-file\") + 1], JSON.stringify({ testResults: [] }));",
      "process.stderr.write(\"2026-12-03T00:00:00.000Z vitest:browser:pool \" + inspect(task, options) + \" finished running\\n\", () => process.exit(0));"
    ].join("\n");
  }

  public async createAsync(standIn: string = AngularTestFoldersFixture.STAND_IN): Promise<string> {
    const root = await FolderCreation.createTemporaryAsync("angular-test-environment-");
    this.folders.push(root);
    const cli = path.join(root, "node_modules", "@angular", "cli", "bin", "ng.js");
    await mkdir(path.dirname(cli), { recursive: true });
    await mkdir(path.join(root, "src", "noldova.desktop.window"), { recursive: true });
    await writeFile(cli, standIn);
    return root;
  }

  public async removeAsync(): Promise<void> {
    for (const folder of this.folders.splice(0))
      await rm(folder, { recursive: true, force: true });
  }
}
