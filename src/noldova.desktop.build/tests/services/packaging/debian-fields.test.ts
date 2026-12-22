/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { ProcessResult } from "../../../src/models/processes/process-result.js";
import { DebianFields } from "../../../src/services/packaging/debian-fields.js";
import { ProcessRunner } from "../../../src/services/processes/process-runner.js";

class FieldRunner extends ProcessRunner {
  private readonly description: ProcessResult;
  private readonly license: ProcessResult;

  public readonly calls: string[] = [];

  public constructor(description: string, license: string, exitCode: number = 0) {
    super();
    this.description = new ProcessResult(exitCode, description, exitCode === 0 ? String.empty : "no such file");
    this.license = new ProcessResult(0, license, String.empty);
  }

  public override captureAsync(command: string, commandArguments: readonly string[], directory: string): Promise<ProcessResult> {
    this.calls.push([command, ...commandArguments, directory].join(" "));
    return Promise.resolve(commandArguments.at(-1) === "License" ? this.license : this.description);
  }
}

@TestClass
export class DebianFieldsTests {
  private static readonly FILE: string = "/work/out/Sample App-1.2.3-linux-x64.deb";

  @TestMethod
  public async acceptsAPackageWithASummaryADescriptionAndItsLicenseAsync(): Promise<void> {
    const runner = new FieldRunner("Keeps samples\n Sample App keeps samples in order.\n", "MIT\n");

    const checked = await new DebianFields(runner, DebianFieldsTests.FILE, "/work").verifyAsync("MIT");

    Assert.areEqual('The Debian package has a summary, "Keeps samples", a description and its license, MIT.', checked);
    Assert.areEqual(`dpkg-deb --field ${DebianFieldsTests.FILE} Description /work|dpkg-deb --field ${DebianFieldsTests.FILE} License /work`, runner.calls.join("|"));
  }

  @TestMethod
  public async acceptsADescriptionWhoseTextFollowsABlankLineAsync(): Promise<void> {
    const checked = await new DebianFields(new FieldRunner("Keeps samples\n .\n Sample App keeps samples in order.\n", "MIT\n"), DebianFieldsTests.FILE, "/work").verifyAsync("MIT");

    Assert.areEqual('The Debian package has a summary, "Keeps samples", a description and its license, MIT.', checked);
  }

  @TestMethod
  public async refusesAPackageWithoutItsSummaryOrItsDescriptionAsync(): Promise<void> {
    for (const [description, shown] of [["\n Sample App keeps samples in order.\n", '"\\n Sample App keeps samples in order.\\n"'], ["Keeps samples\n \n", '"Keeps samples\\n \\n"'],
      ["Keeps samples\n .\n", '"Keeps samples\\n .\\n"'], ["\n \n", '"\\n \\n"'], ["", '""']] as const) {
      const error = await Assert.throwsAsync(() => new DebianFields(new FieldRunner(description, "MIT\n"), DebianFieldsTests.FILE, "/work").verifyAsync("MIT"), BuildException);

      Assert.areEqual(`${DebianFieldsTests.FILE} must have a summary and a description, but its Description is ${shown}.`, error.message);
    }
  }

  @TestMethod
  public async refusesAPackageThatShowsAnotherLicenseAsync(): Promise<void> {
    const error = await Assert.throwsAsync(() => new DebianFields(new FieldRunner("Keeps samples\n Keeps samples\n", "unknown\n"), DebianFieldsTests.FILE, "/work").verifyAsync("MIT"),
      BuildException);

    Assert.areEqual(`${DebianFieldsTests.FILE} shows its license as "unknown", not MIT.`, error.message);
  }

  @TestMethod
  public async saysWhenAFieldCannotBeReadAsync(): Promise<void> {
    const error = await Assert.throwsAsync(() => new DebianFields(new FieldRunner(String.empty, "MIT\n", 2), DebianFieldsTests.FILE, "/work").verifyAsync("MIT"), BuildException);

    Assert.areEqual(`${DebianFieldsTests.FILE}'s Description could not be read: dpkg-deb exited with 2: no such file`, error.message);
  }
}
