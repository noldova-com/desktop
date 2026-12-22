/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ProgramFixture } from "./program.fixture.js";
import { StartedProgramsFixture } from "./started-programs.fixture.js";
import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class ProgramFixtureTests {
  @TestMethod
  public async saysHowAProgramEndedThatPrintedNoLine(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const owned = await new StartedProgramsFixture().startProcessAsync(ProgramFixture.request(folder.path, [ProgramFixture.EXIT, "3"]));

    const failure = await Assert.throwsAsync(() => ProgramFixture.readLineAsync(owned), Error);

    Assert.areEqual("The program ended before it printed a line: exit code 3, signal null, error output \"\".", failure.message);
  }
}
