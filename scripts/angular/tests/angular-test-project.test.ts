/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import "@noldova/context.core";

import { Resources } from "../../resources.ts";
import { AngularTestProject } from "../angular-test-project.ts";
import { AngularTestFoldersFixture } from "./fixtures/angular-test-folders.fixture.ts";

describe("AngularTestProject", () => {
  const folders = new AngularTestFoldersFixture();
  let before: string | undefined;

  beforeEach(() => {
    before = process.env["DEBUG"];
  });

  afterEach(async () => {
    if (Object.isUndefined(before))
      delete process.env["DEBUG"];
    else
      process.env["DEBUG"] = before;
    await folders.removeAsync();
  });

  it("logs Vite's dependency optimizer and Vitest's browser events in every run and asks for the retry only when retrying", async () => {
    const root = await folders.createAsync();
    delete process.env["DEBUG"];
    const project = new AngularTestProject(root);
    const logged: string[] = [];

    for (const isRetrying of [false, true]) {
      await project.testAsync([], isRetrying);
      logged.push(await readFile(path.join(root, Resources.angularTestLogFile), Resources.encoding));
    }

    assert.deepEqual(logged, [JSON.stringify([AngularTestFoldersFixture.LOGGED, null]), JSON.stringify([AngularTestFoldersFixture.LOGGED, "1"])]);
  });

  it("adds Vite's dependency optimizer and Vitest's browser events to the namespaces the caller already logs, once each", async () => {
    const root = await folders.createAsync();
    const project = new AngularTestProject(root);
    const logged: string[] = [];

    for (const debug of ["express:*", "express:*, vite:deps", "vitest:browser:api, vite:deps,", String.empty]) {
      process.env["DEBUG"] = debug;
      await project.testAsync([], false);
      logged.push(await readFile(path.join(root, Resources.angularTestLogFile), Resources.encoding));
    }

    assert.deepEqual(logged, [`express:*,${AngularTestFoldersFixture.LOGGED}`, `express:*,${AngularTestFoldersFixture.LOGGED}`, "vitest:browser:api,vite:deps,vitest:browser:pool,vitest:browser:playwright", AngularTestFoldersFixture.LOGGED]
      .map(t => JSON.stringify([t, null])));
  });

  it("runs the tests once more, saying why, when their browser never asked for its first file", async t => {
    const root = await folders.createAsync(AngularTestFoldersFixture.unasked([Resources.angularTestUnaskedExitCode, 0]));
    const written = t.mock.method(process.stderr, "write", () => true);

    const run = await new AngularTestProject(root).testAsync([], false);

    assert.equal(run.exitCode, 0);
    assert.notEqual(run.result, null);
    assert.equal(await readFile(path.join(root, "src", "noldova.desktop.window", "runs.txt"), Resources.encoding), "xx");
    assert.ok(written.mock.calls.some(u => u.arguments[0] === Resources.angularTestUnaskedRetry));
  });

  it("runs the tests no third time when their browser never asks for its first file again", async t => {
    const root = await folders.createAsync(AngularTestFoldersFixture.unasked([Resources.angularTestUnaskedExitCode, Resources.angularTestUnaskedExitCode, 0]));
    t.mock.method(process.stderr, "write", () => true);

    const run = await new AngularTestProject(root).testAsync([], false);

    assert.equal(run.exitCode, Resources.angularTestUnaskedExitCode);
    assert.equal(run.result, null);
    assert.equal(await readFile(path.join(root, "src", "noldova.desktop.window", "runs.txt"), Resources.encoding), "xx");
  });

  it("runs the tests once when they fail for any other reason", async () => {
    const root = await folders.createAsync(AngularTestFoldersFixture.unasked([1, 0]));

    const run = await new AngularTestProject(root).testAsync([], false);

    assert.equal(run.exitCode, 1);
    assert.equal(await readFile(path.join(root, "src", "noldova.desktop.window", "runs.txt"), Resources.encoding), "x");
  });

  it("keeps the log's last 200 Vitest browser events when the tests fail without a report, and none when they write one, and never writes them to the job", async t => {
    const events = Array.from({ length: 201 }, (_, i) => `2026-12-03T00:00:00.000Z vitest:browser:pool [session] event ${String(i)}`);
    const failing = await folders.createAsync(AngularTestFoldersFixture.browserEvents(["  vite:deps scanning", "Error: the browser closed", "  vitest:browser:api [rpc] Browser API connected to orchestrator",
      ...events], 1, false));
    const reporting = await folders.createAsync(AngularTestFoldersFixture.browserEvents(events, 1, true));
    const passing = await folders.createAsync(AngularTestFoldersFixture.browserEvents(events, 0, false));
    const silent = await folders.createAsync(AngularTestFoldersFixture.browserEvents(["  vite:deps scanning"], 1, false));
    const written = t.mock.method(process.stderr, "write", () => true);

    const failed = await new AngularTestProject(failing).testAsync([], false);
    const reported = await new AngularTestProject(reporting).testAsync([], false);
    const passed = await new AngularTestProject(passing).testAsync([], false);
    const quiet = await new AngularTestProject(silent).testAsync([], false);

    assert.deepEqual(failed.browserEvents, events.slice(1));
    assert.deepEqual([reported.browserEvents, passed.browserEvents, quiet.browserEvents], [[], [], []]);
    const forwarded = written.mock.calls.map(u => String(u.arguments[0])).join(String.empty);
    assert.equal(forwarded, "Error: the browser closed\r\n");
    assert.ok((await readFile(path.join(failing, Resources.angularTestLogFile), Resources.encoding)).includes("vitest:browser:api [rpc] Browser API connected to orchestrator"));
  });

  it("has Vitest write an object it logs on its event's one line, so none of it reaches the job", async t => {
    const root = await folders.createAsync(AngularTestFoldersFixture.multiLineEvent());
    const written = t.mock.method(process.stderr, "write", () => true);

    await new AngularTestProject(root).testAsync([], false);

    const logged = (await readFile(path.join(root, Resources.angularTestLogFile), Resources.encoding)).split("\n").filter(u => u.length > 0);
    const [line = String.empty] = logged;
    assert.equal(logged.length, 1, logged.join("\n"));
    assert.ok(line.includes("vitest:browser:pool { filepath: ") && line.endsWith("} finished running"), line);
    assert.equal(written.mock.calls.map(u => String(u.arguments[0])).join(String.empty), String.empty);
  });

  it("names Vitest's browser events, or their absence, in the log", () => {
    assert.equal(Resources.formatAngularTestBrowserEvents(["  vitest:browser:pool [session] creating session"]),
      "Vitest's last 1 browser events in _build/angular-tests.log:\n  vitest:browser:pool [session] creating session\n");
    assert.equal(Resources.formatAngularTestBrowserEvents([]), "Vitest logged no browser event in _build/angular-tests.log.\n");
  });
});
