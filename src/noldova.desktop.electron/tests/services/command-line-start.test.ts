/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Writable } from "node:stream";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { CommandLineStart } from "@noldova/desktop.electron";

class WrittenError {
  public text: string = String.empty;

  public readonly stream: Writable = new Writable({
    write: (chunk: Buffer, _encoding, callback): void => {
      this.text += chunk.toString();
      callback();
    }
  });
}

@TestClass
export class CommandLineStartTests {
  @TestMethod
  public findsTheCommandLineFlagAnywhereInTheArguments(): void {
    Assert.isTrue(CommandLineStart.isCommandLine(["/tmp/.mount_Sample/sample", "--no-sandbox", "--command-line", "status"]));
    Assert.isTrue(CommandLineStart.isCommandLine(["/opt/Sample/sample", "--command-line"]));
    Assert.isFalse(CommandLineStart.isCommandLine(["/opt/Sample/sample", "--no-sandbox", "status"]));
    Assert.isFalse(CommandLineStart.isCommandLine(["/opt/Sample/sample", "--command-line=status"]));
  }

  @TestMethod
  public async returnsTheRelaysExitCodeAndWritesNothingAsync(): Promise<void> {
    const error = new WrittenError();

    const code = await CommandLineStart.runAsync(() => Promise.resolve(3), error.stream);

    Assert.areEqual(3, code);
    Assert.areEqual(String.empty, error.text);
  }

  @TestMethod
  public async returnsOneAndSaysWhyWhenTheRelayCannotLoadAsync(): Promise<void> {
    const error = new WrittenError();

    const code = await CommandLineStart.runAsync(() => Promise.reject(new Error("Cannot find package '@noldova/context.core'")), error.stream);

    Assert.areEqual(1, code);
    Assert.areEqual("The command line could not load: Error: Cannot find package '@noldova/context.core'\n", error.text);
  }

  @TestMethod
  public async returnsOneAndSaysWhyWhenTheRelayThrowsAsync(): Promise<void> {
    const error = new WrittenError();

    const code = await CommandLineStart.runAsync(() => {
      throw new RangeError("spawnSync failed");
    }, error.stream);

    Assert.areEqual(1, code);
    Assert.areEqual("The command line could not load: RangeError: spawnSync failed\n", error.text);
  }
}
