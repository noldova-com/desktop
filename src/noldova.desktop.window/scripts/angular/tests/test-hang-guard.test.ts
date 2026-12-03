/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";

import "@noldova/context.core";

import { TestHangGuard } from "../test-hang-guard.ts";
import { WatchedRunFixture } from "./fixtures/watched-run.fixture.ts";

describe("TestHangGuard", () => {
  const LIMIT = TestHangGuard.LIMIT_MILLISECONDS;

  beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));

  afterEach(() => mock.timers.reset());

  it("adds itself to the run's reporters, with a limit of 60 s, twice Vitest's 30 s browser hook limit", () => {
    const { guard, reporters } = new WatchedRunFixture();

    assert.deepEqual(reporters, [guard]);
    assert.equal(LIMIT, 60_000);
  });

  it("names the test a file was running when it reported nothing within the limit, and ends the run once", () => {
    const { guard, errors, codes } = new WatchedRunFixture();

    guard.onTestModuleQueued(WatchedRunFixture.file("tests/a.spec.ts"));
    guard.onTestModuleStart(WatchedRunFixture.file("tests/a.spec.ts"));
    guard.onTestCaseReady(WatchedRunFixture.test("tests/a.spec.ts", "A > opens"));
    guard.onTestCaseResult(WatchedRunFixture.test("tests/a.spec.ts", "A > opens"));
    guard.onTestCaseReady(WatchedRunFixture.test("tests/a.spec.ts", "A > closes"));
    mock.timers.tick(LIMIT - 1);
    const early = [...errors];
    mock.timers.tick(LIMIT);

    assert.deepEqual(early, []);
    assert.deepEqual(errors, ["The Angular tests stopped: tests/a.spec.ts reported nothing for 60 s while its test \"A > closes\" ran, past Vitest's own limits."]);
    assert.deepEqual(codes, [1]);
  });

  it("names only the file that stalls while another keeps reporting, whose reports don't reset its watch", () => {
    const run = new WatchedRunFixture();
    const { guard, errors } = run;

    guard.onTestModuleQueued(WatchedRunFixture.file("tests/a.spec.ts"));
    guard.onTestModuleQueued(WatchedRunFixture.file("tests/b.spec.ts"));
    guard.onTestCaseReady(WatchedRunFixture.test("tests/b.spec.ts", "B > waits"));
    for (const name of ["A > one", "A > two", "A > three"]) {
      mock.timers.tick(LIMIT / 4);
      guard.onTestCaseReady(WatchedRunFixture.test("tests/a.spec.ts", name));
      guard.onTestCaseResult(WatchedRunFixture.test("tests/a.spec.ts", name));
    }
    mock.timers.tick(LIMIT / 4);

    assert.deepEqual(errors, ["The Angular tests stopped: tests/b.spec.ts reported nothing for 60 s while its test \"B > waits\" ran, past Vitest's own limits."]);
    assert.equal(run.ends, 1);
  });

  it("lets a test's hooks and body each take most of the limit, and names a hook that runs past it", () => {
    const { guard, errors } = new WatchedRunFixture();
    const opens = WatchedRunFixture.test("tests/a.spec.ts", "A > opens");

    guard.onTestModuleStart(WatchedRunFixture.file("tests/a.spec.ts"));
    guard.onHookStart(WatchedRunFixture.hook("beforeAll", WatchedRunFixture.file("tests/a.spec.ts")));
    mock.timers.tick(LIMIT - 1);
    guard.onHookEnd(WatchedRunFixture.hook("beforeAll", WatchedRunFixture.file("tests/a.spec.ts")));
    guard.onTestCaseReady(WatchedRunFixture.test("tests/a.spec.ts", "A > opens"));
    guard.onHookStart(WatchedRunFixture.hook("beforeEach", opens));
    mock.timers.tick(LIMIT - 1);
    guard.onHookEnd(WatchedRunFixture.hook("beforeEach", opens));
    mock.timers.tick(LIMIT - 1);
    guard.onHookStart(WatchedRunFixture.hook("afterEach", opens));
    mock.timers.tick(LIMIT - 1);
    guard.onHookEnd(WatchedRunFixture.hook("afterEach", opens));
    guard.onTestCaseResult(WatchedRunFixture.test("tests/a.spec.ts", "A > opens"));
    const early = [...errors];
    guard.onHookStart(WatchedRunFixture.hook("afterAll", { module: WatchedRunFixture.file("tests/a.spec.ts") }));
    mock.timers.tick(LIMIT);

    assert.deepEqual(early, []);
    assert.deepEqual(errors, ["The Angular tests stopped: tests/a.spec.ts reported nothing for 60 s in its afterAll hook, past Vitest's own limits."]);
  });

  it("names the last finished test when a file stops between its tests or at its end", () => {
    const { guard, errors } = new WatchedRunFixture();

    guard.onTestModuleStart(WatchedRunFixture.file("tests/a.spec.ts"));
    guard.onTestCaseReady(WatchedRunFixture.test("tests/a.spec.ts", "A > opens"));
    guard.onTestCaseResult(WatchedRunFixture.test("tests/a.spec.ts", "A > opens"));
    mock.timers.tick(LIMIT);

    assert.deepEqual(errors, ["The Angular tests stopped: tests/a.spec.ts reported nothing for 60 s after its test \"A > opens\" finished: in the next test's start, or the file's end, where the browser cleans up and hands over its coverage."]);
  });

  it("names a file that stops while it loads or collects its tests", () => {
    const { guard, errors } = new WatchedRunFixture();

    guard.onTestModuleQueued(WatchedRunFixture.file("tests/a.spec.ts"));
    mock.timers.tick(LIMIT / 2);
    guard.onTestModuleCollected(WatchedRunFixture.file("tests/a.spec.ts"));
    mock.timers.tick(LIMIT);

    assert.deepEqual(errors, ["The Angular tests stopped: tests/a.spec.ts reported nothing for 60 s before its first test: while it loaded or collected its tests."]);
  });

  it("ignores what Vitest reports for a file after its end, from an update the browser sent before it", () => {
    const run = new WatchedRunFixture();
    const { guard, errors } = run;

    guard.onTestModuleStart(WatchedRunFixture.file("tests/a.spec.ts"));
    guard.onTestCaseReady(WatchedRunFixture.test("tests/a.spec.ts", "A > opens"));
    guard.onTestModuleEnd(WatchedRunFixture.file("tests/a.spec.ts"));
    guard.onTestCaseResult(WatchedRunFixture.test("tests/a.spec.ts", "A > opens"));
    guard.onHookEnd(WatchedRunFixture.hook("afterAll", WatchedRunFixture.file("tests/a.spec.ts")));
    guard.onTestModuleStart(WatchedRunFixture.file("tests/b.spec.ts"));
    for (const name of ["B > one", "B > two", "B > three"]) {
      mock.timers.tick(LIMIT / 2);
      guard.onTestCaseReady(WatchedRunFixture.test("tests/b.spec.ts", name));
      guard.onTestCaseResult(WatchedRunFixture.test("tests/b.spec.ts", name));
    }
    guard.onTestModuleEnd(WatchedRunFixture.file("tests/b.spec.ts"));
    mock.timers.tick(LIMIT * 2);

    assert.deepEqual(errors, []);
    assert.equal(run.ends, 0);
  });

  it("ends the run with its own code when the browser never asks for its first file, naming each project's browser sessions", () => {
    const { errors, codes } = new WatchedRunFixture(2, [
      { name: "window", browser: { provider: { name: "playwright" }, state: { orchestrators: new Map([["session", {}]]) } } },
      { name: "starting", browser: { provider: undefined, state: { orchestrators: new Map() } } },
      { name: "node" }
    ]);

    mock.timers.tick(LIMIT - 1);
    const early = [...errors];
    mock.timers.tick(1);

    assert.deepEqual(early, []);
    assert.deepEqual(errors, ["The Angular tests stopped: Vitest reported nothing for 60 s before any file started: the browser never asked for its first file. Its browser sessions: "
      + "project \"window\" has started its playwright provider, pages: 1 connected; project \"starting\" has not started its browser provider, pages: 0 connected; "
      + "project \"node\" has no browser."]);
    assert.deepEqual(codes, [TestHangGuard.UNASKED_EXIT_CODE]);
  });

  it("says Vitest has no project when the browser never asks for its first file in a run without one", () => {
    const { errors } = new WatchedRunFixture(2, []);

    mock.timers.tick(LIMIT);

    assert.deepEqual(errors, ["The Angular tests stopped: Vitest reported nothing for 60 s before any file started: the browser never asked for its first file. "
      + "Its browser sessions: none, as Vitest has no project."]);
  });

  it("ends the run when Vitest reports nothing between files", () => {
    const { guard, errors, codes } = new WatchedRunFixture();

    guard.onTestModuleQueued(WatchedRunFixture.file("tests/a.spec.ts"));
    guard.onTestModuleStart(WatchedRunFixture.file("tests/a.spec.ts"));
    guard.onTestModuleEnd(WatchedRunFixture.file("tests/a.spec.ts"));
    mock.timers.tick(LIMIT - 1);
    const early = [...errors];
    mock.timers.tick(1);

    assert.deepEqual(early, []);
    assert.deepEqual(errors, ["The Angular tests stopped: Vitest reported nothing for 60 s between files, with every file that started ended."]);
    assert.deepEqual(codes, [1]);
  });

  it("stops watching the run once its last file ends, so the coverage that follows without reports never ends it", () => {
    const run = new WatchedRunFixture();
    const { guard, errors } = run;

    for (const name of ["tests/a.spec.ts", "tests/b.spec.ts"]) {
      guard.onTestModuleQueued(WatchedRunFixture.file(name));
      guard.onTestModuleStart(WatchedRunFixture.file(name));
      guard.onTestCaseReady(WatchedRunFixture.test(name, "A > opens"));
      guard.onTestCaseResult(WatchedRunFixture.test(name, "A > opens"));
      guard.onTestModuleEnd(WatchedRunFixture.file(name));
    }
    mock.timers.tick(LIMIT * 2);

    assert.deepEqual(errors, []);
    assert.equal(run.ends, 0);
  });

  it("watches nothing once the run ends", () => {
    const run = new WatchedRunFixture();
    const { guard, errors } = run;

    guard.onTestModuleQueued(WatchedRunFixture.file("tests/a.spec.ts"));
    guard.onTestCaseReady(WatchedRunFixture.test("tests/a.spec.ts", "A > opens"));
    guard.onTestRunEnd();
    mock.timers.tick(LIMIT * 2);

    assert.deepEqual(errors, []);
    assert.equal(run.ends, 0);
  });
});
