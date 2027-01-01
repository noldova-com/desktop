/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { PassThrough } from "node:stream";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { BuildCommandLine } from "@noldova/desktop.build";

import { NamedEngineInstall } from "../../../src/services/desktop/named-engine-install.js";
import { NamedEngineFixture } from "../../fixtures/named-engine.fixture.js";

@TestClass
export class InstallElectronTests {
  @TestMethod
  public async takesNoArgumentAsync(): Promise<void> {
    await using engine = await NamedEngineFixture.createAsync();

    Assert.areEqual("2 Usage: noldova-desktop-build install-electron\n", await InstallElectronTests.runAsync(engine, ["--force"]));
  }

  @TestMethod
  public async succeedsOnceTheNamedElectronIsThereAndNamesWhatIsWrongAsync(): Promise<void> {
    await using engine = await NamedEngineFixture.createAsync();
    await new NamedEngineInstall(await engine.selectAsync(), engine.download).runAsync(new PassThrough());

    const installed = await InstallElectronTests.runAsync(engine);
    await engine.nameAsync({ version: "latest" });
    const wrong = await InstallElectronTests.runAsync(engine);

    Assert.areEqual("0 null", installed);
    Assert.areEqual("1 The root package.json's desktop.electron.version must be one exact version, such as 1.2.3 or 1.2.3+build, without a range or a leading v.\n", wrong);
  }

  @TestMethod
  public async passesOnAnyOtherFailureAsync(): Promise<void> {
    await using engine = await NamedEngineFixture.createAsync();
    await engine.writeAsync({ "package.json": "{" });

    await Assert.throwsAsync(() => InstallElectronTests.runAsync(engine), Error);
  }

  private static async runAsync(engine: NamedEngineFixture, commandArguments: readonly string[] = []): Promise<string> {
    const output = new PassThrough();
    const exitCode = await new BuildCommandLine(engine.path, {}, "linux", "x64", output, output).runAsync(["install-electron", ...commandArguments]);
    return `${exitCode} ${String(output.read())}`;
  }
}
