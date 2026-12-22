/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { RegistryVariable } from "../../../src/models/registry-variable.js";
import { WindowsEnvironment } from "../../../src/services/environment/windows-environment.js";
import { EnvironmentKeysFixture } from "../../fixtures/environment-keys.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class WindowsEnvironmentTests {
  private static readonly INHERITED: Readonly<Record<string, string>> = { SystemRoot: "C:\\Windows", Path: "C:\\Windows\\system32", TEMP: "C:\\Temp", OLD: "kept" };
  private static readonly UNREAD: string = "Programs start with the last environment read, or the app's own, since the person's current environment could not be read: ";

  @TestMethod
  public async laysTheMachinesAndThenThePersonsVariablesOverTheInheritedOnesExpandedAsWindowsDoesWithBothPathsJoined(): Promise<void> {
    const keys = new EnvironmentKeysFixture();
    const diagnostics = new TextOutputFixture();
    keys.machine = [
      new RegistryVariable("PATH", "%SystemRoot%\\system32;C:\\Tools", true),
      new RegistryVariable("temp", "%TOOLS%\\temp", true),
      new RegistryVariable("TOOLS", "C:\\Tools", false)
    ];
    keys.person = [
      new RegistryVariable("Path", "%USERPROFILE%\\bin", true),
      new RegistryVariable("USERPROFILE", "C:\\Users\\person", false),
      new RegistryVariable("LITERAL", "100%", false),
      new RegistryVariable("UNKNOWN", "%NOT_SET%\\x%", true)
    ];

    const environment = await new WindowsEnvironment(WindowsEnvironmentTests.INHERITED, keys, diagnostics).readAsync();

    Assert.areEqual(JSON.stringify({
      SystemRoot: "C:\\Windows", PATH: "C:\\Windows\\system32;C:\\Tools;C:\\Users\\person\\bin", temp: "C:\\Tools\\temp", OLD: "kept", TOOLS: "C:\\Tools",
      USERPROFILE: "C:\\Users\\person", LITERAL: "100%", UNKNOWN: "%NOT_SET%\\x%"
    }), JSON.stringify(environment));
    Assert.areEqual(String.empty, diagnostics.text);
  }

  @TestMethod
  public async keepsTheOnlyPathWhenOneKeyHasNone(): Promise<void> {
    const keys = new EnvironmentKeysFixture();
    keys.person = EnvironmentKeysFixture.plain({ PATH: "C:\\Users\\person\\bin" });

    const environment = await new WindowsEnvironment(WindowsEnvironmentTests.INHERITED, keys, new TextOutputFixture()).readAsync();

    Assert.areEqual("C:\\Users\\person\\bin", environment["PATH"]);
  }

  @TestMethod
  public async keepsTheInheritedPathWhenNeitherKeyHasOne(): Promise<void> {
    const keys = new EnvironmentKeysFixture();
    keys.machine = EnvironmentKeysFixture.plain({ TOOLS: "C:\\Tools" });

    const environment = await new WindowsEnvironment(WindowsEnvironmentTests.INHERITED, keys, new TextOutputFixture()).readAsync();

    Assert.areEqual(JSON.stringify({ ...WindowsEnvironmentTests.INHERITED, TOOLS: "C:\\Tools" }), JSON.stringify(environment));
  }

  @TestMethod
  public async readsTheKeysAgainForEachCall(): Promise<void> {
    const keys = new EnvironmentKeysFixture();
    const source = new WindowsEnvironment(WindowsEnvironmentTests.INHERITED, keys, new TextOutputFixture());

    keys.person = EnvironmentKeysFixture.plain({ ADDED: "first" });
    const first = await source.readAsync();
    keys.person = EnvironmentKeysFixture.plain({ ADDED: "second" });
    const second = await source.readAsync();

    Assert.areEqual("first", first["ADDED"]);
    Assert.areEqual("second", second["ADDED"]);
    Assert.areEqual(2, keys.reads);
  }

  @TestMethod
  public async givesTheInheritedEnvironmentAndSaysWhyWhenTheKeysCannotBeReadAndReadsThemAgainNextTime(): Promise<void> {
    const keys = new EnvironmentKeysFixture();
    const diagnostics = new TextOutputFixture();
    const source = new WindowsEnvironment(WindowsEnvironmentTests.INHERITED, keys, diagnostics);
    keys.person = EnvironmentKeysFixture.plain({ ADDED: "own" });

    keys.failure = new Error("RegOpenKeyExW failed with Windows error 5.");
    const environment = await source.readAsync();
    keys.failure = null;
    const next = await source.readAsync();

    Assert.areEqual(WindowsEnvironmentTests.INHERITED, environment);
    Assert.areEqual("own", next["ADDED"]);
    Assert.areEqual(`${WindowsEnvironmentTests.UNREAD}RegOpenKeyExW failed with Windows error 5.\n`, diagnostics.text);
  }

  @TestMethod
  public async addsWhatTheFailureCameFromToTheReason(): Promise<void> {
    const keys = new EnvironmentKeysFixture();
    const diagnostics = new TextOutputFixture();
    keys.failure = new Error("The addon could not load.", { cause: new Error("Access is denied.") });

    const environment = await new WindowsEnvironment(WindowsEnvironmentTests.INHERITED, keys, diagnostics).readAsync();

    Assert.areEqual(WindowsEnvironmentTests.INHERITED, environment);
    Assert.areEqual(`${WindowsEnvironmentTests.UNREAD}The addon could not load. Access is denied.\n`, diagnostics.text);
  }

  @TestMethod
  public async givesTheInheritedEnvironmentWithoutAReadOnceEnded(): Promise<void> {
    const keys = new EnvironmentKeysFixture();
    const diagnostics = new TextOutputFixture();
    const source = new WindowsEnvironment(WindowsEnvironmentTests.INHERITED, keys, diagnostics);

    source.end();
    const environment = await source.readAsync();

    Assert.areEqual(WindowsEnvironmentTests.INHERITED, environment);
    Assert.areEqual(0, keys.reads);
    Assert.areEqual(String.empty, diagnostics.text);
  }
}
