/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import "@noldova/context.core";

import { FolderCreation } from "../../../src/noldova.desktop.build/src/services/files/folder-creation.ts";
import { Resources } from "../../resources.ts";
import { AngularTestProject } from "../angular-test-project.ts";

const STAND_IN = [
  "const { writeFileSync } = require(\"node:fs\");",
  "const report = process.argv[process.argv.indexOf(\"--output-file\") + 1];",
  "writeFileSync(report, JSON.stringify({ testResults: [] }));",
  "process.stderr.write(JSON.stringify([process.env.DEBUG ?? null, process.env.NOLDOVA_TEST_RETRY ?? null]));"
].join("\n");

const UNASKED = (exitCodes: readonly number[]): string => [
  "const { appendFileSync, existsSync, readFileSync, writeFileSync } = require(\"node:fs\");",
  "const path = require(\"node:path\");",
  "const counter = path.join(process.cwd(), \"runs.txt\");",
  "const run = existsSync(counter) ? readFileSync(counter, \"utf8\").length : 0;",
  "appendFileSync(counter, \"x\");",
  `const code = ${JSON.stringify(exitCodes)}[run];`,
  "if (code === 0) writeFileSync(process.argv[process.argv.indexOf(\"--output-file\") + 1], JSON.stringify({ testResults: [] }));",
  "process.exit(code);"
].join("\n");

const LOGGED = "vite:deps,vitest:browser:pool,vitest:browser:api,vitest:browser:playwright";

const folders: string[] = [];

const createAsync = async (standIn: string = STAND_IN): Promise<string> => {
  const root = await FolderCreation.createTemporaryAsync("angular-test-environment-");
  folders.push(root);
  const cli = path.join(root, "node_modules", "@angular", "cli", "bin", "ng.js");
  await mkdir(path.dirname(cli), { recursive: true });
  await mkdir(path.join(root, "src", "noldova.desktop.window"), { recursive: true });
  await writeFile(cli, standIn);
  return root;
};

describe("AngularTestProject", () => {
  let before: string | undefined;

  beforeEach(() => {
    before = process.env["DEBUG"];
  });

  afterEach(async () => {
    if (Object.isUndefined(before))
      delete process.env["DEBUG"];
    else
      process.env["DEBUG"] = before;
    for (const folder of folders.splice(0))
      await rm(folder, { recursive: true, force: true });
  });

  it("logs Vite's dependency optimizer and Vitest's browser events in every run and asks for the retry only when retrying", async () => {
    const root = await createAsync();
    delete process.env["DEBUG"];
    const project = new AngularTestProject(root);
    const logged: string[] = [];

    for (const isRetrying of [false, true]) {
      await project.testAsync([], isRetrying);
      logged.push(await readFile(path.join(root, Resources.angularTestLogFile), Resources.encoding));
    }

    assert.deepEqual(logged, [JSON.stringify([LOGGED, null]), JSON.stringify([LOGGED, "1"])]);
  });

  it("adds Vite's dependency optimizer and Vitest's browser events to the namespaces the caller already logs, once each", async () => {
    const root = await createAsync();
    const project = new AngularTestProject(root);
    const logged: string[] = [];

    for (const debug of ["express:*", "express:*, vite:deps", "vitest:browser:api, vite:deps,", String.empty]) {
      process.env["DEBUG"] = debug;
      await project.testAsync([], false);
      logged.push(await readFile(path.join(root, Resources.angularTestLogFile), Resources.encoding));
    }

    assert.deepEqual(logged, [`express:*,${LOGGED}`, `express:*,${LOGGED}`, "vitest:browser:api,vite:deps,vitest:browser:pool,vitest:browser:playwright", LOGGED]
      .map(t => JSON.stringify([t, null])));
  });

  it("runs the tests once more, saying why, when their browser never asked for its first file", async t => {
    const root = await createAsync(UNASKED([Resources.angularTestUnaskedExitCode, 0]));
    const written = t.mock.method(process.stderr, "write", () => true);

    const run = await new AngularTestProject(root).testAsync([], false);

    assert.equal(run.exitCode, 0);
    assert.notEqual(run.result, null);
    assert.equal(await readFile(path.join(root, "src", "noldova.desktop.window", "runs.txt"), Resources.encoding), "xx");
    assert.ok(written.mock.calls.some(u => u.arguments[0] === Resources.angularTestUnaskedRetry));
  });

  it("runs the tests no third time when their browser never asks for its first file again", async t => {
    const root = await createAsync(UNASKED([Resources.angularTestUnaskedExitCode, Resources.angularTestUnaskedExitCode, 0]));
    t.mock.method(process.stderr, "write", () => true);

    const run = await new AngularTestProject(root).testAsync([], false);

    assert.equal(run.exitCode, Resources.angularTestUnaskedExitCode);
    assert.equal(run.result, null);
    assert.equal(await readFile(path.join(root, "src", "noldova.desktop.window", "runs.txt"), Resources.encoding), "xx");
  });

  it("runs the tests once when they fail for any other reason", async () => {
    const root = await createAsync(UNASKED([1, 0]));

    const run = await new AngularTestProject(root).testAsync([], false);

    assert.equal(run.exitCode, 1);
    assert.equal(await readFile(path.join(root, "src", "noldova.desktop.window", "runs.txt"), Resources.encoding), "x");
  });
});
