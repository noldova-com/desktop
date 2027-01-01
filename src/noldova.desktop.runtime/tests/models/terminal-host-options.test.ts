/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { TerminalHostOptions } from "../../src/models/terminal-host-options.js";

@TestClass
export class TerminalHostOptionsTests {
  private static readonly ROOT: string = path.resolve("noldova-desktop-data");

  @TestMethod
  public readsTheDataDirectoryAndTheIdleGraceAndWritesThemBack(): void {
    const options = TerminalHostOptions.parse(["--idle-grace", "250", "--data-dir", TerminalHostOptionsTests.ROOT]);
    const defaults = TerminalHostOptions.parse(["--data-dir", TerminalHostOptionsTests.ROOT]);

    Assert.areEqual(TerminalHostOptionsTests.ROOT, options.dataDirectory.root);
    Assert.areEqual(250, options.idleGraceMilliseconds);
    Assert.areEqual(30_000, defaults.idleGraceMilliseconds);
    Assert.areEqual(JSON.stringify(["--data-dir", TerminalHostOptionsTests.ROOT, "--idle-grace", "250"]), JSON.stringify(options.toArguments()));
    Assert.areEqual(JSON.stringify(TerminalHostOptions.parse(options.toArguments())), JSON.stringify(options));
  }

  @TestMethod
  public keepsTheSeparateHostsFilesApartAndItsSocketShort(): void {
    const primary = TerminalHostOptions.parse(["--data-dir", TerminalHostOptionsTests.ROOT]);
    const other = TerminalHostOptions.parse([...primary.toArguments(), "--instance", "0123456789abcdef"]);
    const parsed = TerminalHostOptions.parse(other.toArguments());
    Assert.isTrue(parsed.socket !== primary.socket && parsed.socket.length <= primary.socket.length);
    Assert.isTrue(parsed.discoveryFile !== primary.discoveryFile);
    Assert.isTrue(parsed.lockDirectory.root !== primary.lockDirectory.root);
    Assert.areEqual(primary.copiesFolder, parsed.copiesFolder);
    Assert.areEqual(other.discoveryFile, parsed.discoveryFile);
  }

  @TestMethod
  @TestData("--instance,../folder", "The argument --instance ../folder is not valid. (Parameter 'arguments')")
  @TestData("--data-dir", "The argument --data-dir needs a value. (Parameter 'arguments')")
  @TestData("--idle-grace,5", "The --data-dir argument is required. (Parameter 'arguments')")
  @TestData("--idle-grace,soon,--data-dir,/data", "The argument --idle-grace soon is not valid. (Parameter 'arguments')")
  @TestData("--launch-timeout,5,--data-dir,/data", "The argument --launch-timeout 5 is not valid. (Parameter 'arguments')")
  public refusesArgumentsItDoesNotTake(entryArguments: string, message: string): void {
    const exception = Assert.throws(() => TerminalHostOptions.parse(entryArguments.split(",")), ArgumentException);

    Assert.areEqual(message, exception.message);
  }
}
