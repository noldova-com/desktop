/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ProgramRequestFixture } from "./program-request.fixture.js";
import { ProgramFixture } from "./program.fixture.js";
import { StartedProgramsFixture } from "./started-programs.fixture.js";
import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class ProgramFixtureTests {
  @TestMethod
  public async saysHowAProgramEndedThatPrintedNoLine(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const owned = await new StartedProgramsFixture().startProcessAsync(ProgramRequestFixture.create(folder.path, [ProgramFixture.EXIT, "3"]));

    const failure = await Assert.throwsAsync(() => ProgramFixture.readLineAsync(owned), Error);

    Assert.areEqual("The program ended before it printed a line: exit code 3, signal null, error output \"\".", failure.message);
  }

  @TestMethod
  public async startsWithoutLoadingTheRuntimeSoALoadedComputerDoesNotDelayIt(): Promise<void> {
    const print = "import { registerHooks } from \"node:module\"; registerHooks({ load: (url, context, next) => { process.stderr.write(`${url}\\n`); return next(url, context); } });";

    const { stderr } = await promisify(execFile)(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(print)}`, ProgramFixture.file, ProgramFixture.EXIT, "0"]);

    const loaded = stderr.split("\n").filter(t => t.startsWith("file:"));
    Assert.isTrue(loaded.some(t => t.endsWith("/program.fixture.js")), stderr);
    Assert.areEqual(String.empty, loaded.filter(t => !t.endsWith(".fixture.js") && !t.includes("context.core")).join("\n"));
  }
}
