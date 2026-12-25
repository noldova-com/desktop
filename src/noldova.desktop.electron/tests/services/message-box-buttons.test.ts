/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { MessageBoxOptions } from "electron";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { MessageBoxButtons } from "../../src/services/message-box-buttons.js";

@TestClass
export class MessageBoxButtonsTests {
  @TestMethod
  public keepsTheTextOfAnOkButtonOnLinux(): void {
    const options: MessageBoxOptions = { message: "a", buttons: ["OK", "Cancel"] };

    Assert.areEqual(JSON.stringify({ message: "a", buttons: ["_OK", "Cancel"] }), JSON.stringify(MessageBoxButtons.adapt(options, "linux")));
    Assert.areEqual(JSON.stringify({ message: "a" }), JSON.stringify(MessageBoxButtons.adapt({ message: "a" }, "linux")));
    Assert.areEqual(options, MessageBoxButtons.adapt(options, "win32"));
    Assert.areEqual(options, MessageBoxButtons.adapt(options, "darwin"));
  }
}
