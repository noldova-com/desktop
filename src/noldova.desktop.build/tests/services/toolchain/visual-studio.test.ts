/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm } from "node:fs/promises";
import path from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { ProcessResult } from "../../../src/models/processes/process-result.js";
import { Resources } from "../../../src/resources.js";
import { VisualStudio } from "../../../src/services/toolchain/visual-studio.js";
import { RecordingRunnerFixture } from "../../fixtures/recording-runner.fixture.js";
import { VisualStudioFixture } from "../../fixtures/visual-studio.fixture.js";

@TestClass
export class VisualStudioTests {
  @TestMethod
  public async describesEachInstallationItsCompilerAndTheWindowsKitsAsync(): Promise<void> {
    const studio = await VisualStudioFixture.createAsync();
    try {
      const runner = new RecordingRunnerFixture(studio.listing);

      const described = await new VisualStudio(runner, studio.environment).describeAsync();

      Assert.areEqual([studio.listing.output, "14.50.1", Resources.missingInputHash, "10.0.26100.0"].join("|"), described.join("|"));
      const locator = path.join(studio.programs, ...Resources.visualStudioLocatorSegments);
      Assert.areEqual([locator, ...Resources.visualStudioLocatorArguments, path.dirname(locator), "60000"].join("|"), runner.calls.map(t => t.join("|")).join());
    }
    finally {
      await rm(studio.root, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async refusesAMachineWithoutTheLocatorAsync(): Promise<void> {
    for (const environment of [{}, { [Resources.windowsProgramsVariable]: path.join("no", "programs") }]) {
      const error = await Assert.throwsAsync(() => new VisualStudio(new RecordingRunnerFixture(), environment).describeAsync(), BuildException);

      Assert.areEqual(Resources.formatVisualStudioLocatorMissing(path.join(environment[Resources.windowsProgramsVariable] ?? "", ...Resources.visualStudioLocatorSegments)), error.message);
    }
  }

  @TestMethod
  public async refusesAFailedLocatorAndInstallationsWithoutACompilerAsync(): Promise<void> {
    const studio = await VisualStudioFixture.createAsync();
    try {
      const failed = await Assert.throwsAsync(() => new VisualStudio(new RecordingRunnerFixture(new ProcessResult(87, "out", "err")), studio.environment).describeAsync(), BuildException);
      const none = await Assert.throwsAsync(() => new VisualStudio(new RecordingRunnerFixture(new ProcessResult(0, "[]", "")), studio.environment).describeAsync(), BuildException);

      Assert.areEqual(Resources.formatVisualStudioLocatorFailed(87, "outerr"), failed.message);
      Assert.areEqual(Resources.visualStudioWithoutCompiler, none.message);
    }
    finally {
      await rm(studio.root, { recursive: true, force: true });
    }
  }
}
