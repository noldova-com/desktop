/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { promisify } from "node:util";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { AddonIncompleteException, AddonUnexpectedValueException } from "@noldova/desktop.runtime";

import { EnvironmentUnsettledException } from "../../../src/exceptions/environment-unsettled.exception.js";
import type { RegistryVariable } from "../../../src/models/registry-variable.js";
import { WindowsEnvironmentKeys } from "../../../src/services/environment/windows-environment-keys.js";
import { AddonModuleFixture } from "../../fixtures/addon-module.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { RegistryValueFixture } from "../../fixtures/registry-value.fixture.js";

@TestClass
export class WindowsEnvironmentKeysTests {
  private static readonly PERSON_KEY: string = "HKCU\\Environment";
  private static readonly SYSTEM_FOLDER: string = path.win32.join(process.env["SystemRoot"] ?? "C:\\Windows", "System32");
  private static readonly SCRIPT: string = [
    "$machine = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment')",
    "$person = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment')",
    "foreach ($key in @($machine, $person)) {",
    "  foreach ($name in $key.GetValueNames()) {",
    "    $kind = $key.GetValueKind($name)",
    "    if ($name -ne '' -and ($kind -eq 'String' -or $kind -eq 'ExpandString')) {",
    "      $text = [string]$key.GetValue($name, '', 'DoNotExpandEnvironmentNames')",
    "      [Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(\"$($key.Name[5])|$name|$($kind -eq 'ExpandString')|$text\")))",
    "    }",
    "  }",
    "}"
  ].join("\n");

  private static async runAsync(program: string, ...launchArguments: string[]): Promise<string> {
    return (await promisify(execFile)(path.win32.join(WindowsEnvironmentKeysTests.SYSTEM_FOLDER, program), launchArguments, { windowsHide: true })).stdout;
  }

  private static runPowerShellAsync(script: string): Promise<string> {
    return WindowsEnvironmentKeysTests.runAsync("WindowsPowerShell\\v1.0\\powershell.exe", "-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand",
      Buffer.from(script, "utf16le").toString("base64"));
  }

  private static describe(scope: string, variables: readonly RegistryVariable[]): readonly string[] {
    return variables.map(t => `${scope}|${t.name}|${t.isExpandable ? "True" : "False"}|${t.value}`);
  }

  @TestMethod
  public async asksTheAddonForTheMachinesAndForThePersonsVariables(): Promise<void> {
    await using fake = await AddonModuleFixture.createAsync("{ readEnvironmentKey: isMachine => [[\"Path\", isMachine ? \"machine\" : \"person\", isMachine]] }");
    const keys = new WindowsEnvironmentKeys(fake.file);

    Assert.areEqual("M|Path|True|machine", WindowsEnvironmentKeysTests.describe("M", keys.readMachine()).join(","));
    Assert.areEqual("P|Path|False|person", WindowsEnvironmentKeysTests.describe("P", keys.readPerson()).join(","));
  }

  @TestMethod
  @TestData("null")
  @TestData("[null]")
  @TestData("[[\"Path\", \"C:\"]]")
  @TestData("[[1, \"C:\", true]]")
  @TestData("[[\"Path\", 1, true]]")
  @TestData("[[\"Path\", \"C:\", 1]]")
  public async refusesAnAnswerThatIsNotAListOfVariables(answer: string): Promise<void> {
    await using fake = await AddonModuleFixture.createAsync(`{ readEnvironmentKey: () => ${answer} }`);

    Assert.throws(() => new WindowsEnvironmentKeys(fake.file).readMachine(), AddonUnexpectedValueException);
  }

  @TestMethod
  public async readsAKeyUntilTwoReadsInARowGiveTheSameVariables(): Promise<void> {
    await using fake = await AddonModuleFixture.createAsync(
      "(texts => ({ readEnvironmentKey: () => [[\"Path\", texts.shift(), false]] }))([\"first\", \"second\", \"third\", \"third\", \"fourth\"])");

    Assert.areEqual("P|Path|False|third", WindowsEnvironmentKeysTests.describe("P", new WindowsEnvironmentKeys(fake.file).readPerson()).join(","));
  }

  @TestMethod
  public async stopsReadingAKeyThatKeepsChangingAfterTenReads(): Promise<void> {
    await using fake = await AddonModuleFixture.createAsync("(reads => ({ readEnvironmentKey: () => [[\"Path\", String(++reads.count), false]], reads }))({ count: 0 })");
    const keys = new WindowsEnvironmentKeys(fake.file);

    Assert.throws(() => keys.readPerson(), EnvironmentUnsettledException);
    Assert.areEqual(10, createRequire(import.meta.url)(fake.file).reads.count);
  }

  @TestMethod
  public async refusesAnAddonWithoutTheFunction(): Promise<void> {
    await using fake = await AddonModuleFixture.createAsync("{ isSameUser: () => true }");

    Assert.throws(() => new WindowsEnvironmentKeys(fake.file).readPerson(), AddonIncompleteException);
  }

  @TestMethod
  @PlatformFixture.windowsOnly()
  public async readsTheSameNamesTextsAndKindsAsWindowsPowerShellDoes(): Promise<void> {
    const mark = `NOLDOVA_TEST_${randomUUID()}`;
    const long = "x".repeat(6_000);
    const added = [
      new RegistryValueFixture(`${mark}_TEXT`, "REG_SZ", "100% caf\u00e9 \u4e16"),
      new RegistryValueFixture(`${mark}_EXPAND`, "REG_EXPAND_SZ", "%SystemRoot%\\x;%NOT_SET%"), new RegistryValueFixture(`${mark}_EMPTY`, "REG_SZ", String.empty),
      new RegistryValueFixture(`${mark}_LINES`, "REG_SZ", "first\r\nsecond\n"), new RegistryValueFixture(`${mark}_\u0416\u4e16`, "REG_SZ", "\u0416\u05d0\u{1f600}"),
      new RegistryValueFixture(`${mark}_LONG`, "REG_SZ", long), new RegistryValueFixture(`${mark}_NUMBER`, "REG_DWORD", "7")
    ];
    try {
      for (const { name, kind, text } of added)
        await WindowsEnvironmentKeysTests.runAsync("reg.exe", "add", WindowsEnvironmentKeysTests.PERSON_KEY, "/v", name, "/t", kind, "/d", text, "/f");
      const keys = WindowsEnvironmentKeys.create();

      const read = [...WindowsEnvironmentKeysTests.describe("L", keys.readMachine()), ...WindowsEnvironmentKeysTests.describe("C", keys.readPerson())];
      const output = await WindowsEnvironmentKeysTests.runPowerShellAsync(WindowsEnvironmentKeysTests.SCRIPT);
      const expected = output.split(/\r?\n/u).filter(t => t.length > 0).map(t => Buffer.from(t, "base64").toString("utf8"));

      Assert.areEqual(JSON.stringify(expected), JSON.stringify(read));
      Assert.isTrue(read.includes(`C|${mark}_TEXT|False|100% caf\u00e9 \u4e16`));
      Assert.isTrue(read.includes(`C|${mark}_EXPAND|True|%SystemRoot%\\x;%NOT_SET%`));
      Assert.isTrue(read.includes(`C|${mark}_EMPTY|False|`));
      Assert.isTrue(read.includes(`C|${mark}_LONG|False|${long}`));
      Assert.isTrue(read.includes(`C|${mark}_LINES|False|first\r\nsecond\n`));
      Assert.isTrue(read.includes(`C|${mark}_\u0416\u4e16|False|\u0416\u05d0\u{1f600}`));
      Assert.isFalse(read.some(t => t.includes(`${mark}_NUMBER`)));
    }
    finally {
      for (const { name } of added)
        await WindowsEnvironmentKeysTests.runAsync("reg.exe", "delete", WindowsEnvironmentKeysTests.PERSON_KEY, "/v", name, "/f").catch(() => null);
    }
  }

  @TestMethod
  @PlatformFixture.windowsOnly()
  public async endsATextAtItsFirstEndMarkSoAProgramCanStartWithIt(): Promise<void> {
    const name = `NOLDOVA_TEST_${randomUUID()}`;
    try {
      await WindowsEnvironmentKeysTests.runPowerShellAsync(["$key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)",
        `$key.SetValue('${name}_TWO', "first$([char]0)")`, `$key.SetValue('${name}_AFTER', "first$([char]0)second")`].join("\n"));

      const read = WindowsEnvironmentKeysTests.describe("C", WindowsEnvironmentKeys.create().readPerson());

      Assert.isTrue(read.includes(`C|${name}_TWO|False|first`));
      Assert.isTrue(read.includes(`C|${name}_AFTER|False|first`));
    }
    finally {
      for (const end of ["TWO", "AFTER"])
        await WindowsEnvironmentKeysTests.runAsync("reg.exe", "delete", WindowsEnvironmentKeysTests.PERSON_KEY, "/v", `${name}_${end}`, "/f").catch(() => null);
    }
  }
}
