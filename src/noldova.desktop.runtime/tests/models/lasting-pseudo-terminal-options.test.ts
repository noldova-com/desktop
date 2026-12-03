/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { LastingPseudoTerminalOptions } from "@noldova/desktop.runtime";

@TestClass
export class LastingPseudoTerminalOptionsTests {
  @TestMethod
  public keepsAKeyOfOneTo256Characters(): void {
    const shortest = new LastingPseudoTerminalOptions("a", "file:///modules/node-pty/lib/index.js");
    const longest = new LastingPseudoTerminalOptions("k".repeat(256), "file:///modules/node-pty/lib/index.js");

    Assert.areEqual("a", shortest.key);
    Assert.areEqual(256, longest.key.length);
    Assert.areEqual("file:///modules/node-pty/lib/index.js", longest.libraryUrl);
  }

  @TestMethod
  @TestData(0)
  @TestData(257)
  public refusesAKeyOutsideOneTo256Characters(length: number): void {
    const error = Assert.throws(() => new LastingPseudoTerminalOptions("k".repeat(length), "file:///modules/node-pty/lib/index.js"), ArgumentException);

    Assert.areEqual("key", error.parameterName);
    Assert.areEqual("A lasting pseudo-terminal's key must be 1 to 256 characters long. (Parameter 'key')", error.message);
  }

  @TestMethod
  @TestData("")
  @TestData("  ")
  public refusesAnEmptyOrWhitespaceLibraryUrl(libraryUrl: string): void {
    const error = Assert.throws(() => new LastingPseudoTerminalOptions("shell-1", libraryUrl), ArgumentException);

    Assert.areEqual("libraryUrl", error.parameterName);
  }
}
