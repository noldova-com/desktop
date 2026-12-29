/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { PassThrough } from "node:stream";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { OutputGuard } from "@noldova/desktop.runtime";

@TestClass
export class OutputGuardTests {
  @TestMethod
  public async writesOnlyUntilTheFirstFailedWriteAlsoWhenLinesWaitTogether(): Promise<void> {
    const output = new PassThrough({ encoding: "utf8" });
    const outcomes: string[] = [];
    const write = (text: string): boolean => output.write(text, error => outcomes.push(`${text} ${error?.message ?? "done"}`));
    OutputGuard.protect(output);

    write("read");
    output.emit("error", new Error("write EPIPE"));
    write("alone");
    output.cork();
    write("first");
    write("second");
    output.uncork();
    await setImmediate();

    Assert.areEqual("read", output.read());
    Assert.isNull(output.read());
    Assert.areEqual(0, output.writableLength);
    Assert.areEqual("read done|alone done|first done|second done", outcomes.join("|"));
  }
}
