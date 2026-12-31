/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { HeldTerminalHost } from "../../src/models/held-terminal-host.js";

@TestClass
export class HeldTerminalHostTests {
  @TestMethod
  public readsBackWhatItWritesAndRefusesAnUnknownField(): void {
    const json = new HeldTerminalHost("host-1", 2).toJson();

    const read = HeldTerminalHost.fromJson(JSON.parse(JSON.stringify(json)));

    Assert.areEqual("host-1", read.id);
    Assert.areEqual(2, read.runtimeRuns);
    Assert.throws(() => HeldTerminalHost.fromJson({ ...json, extra: 1 }), JsonException);
  }
}
