/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { ElectronMainFixture } from "../fixtures/electron-main.fixture.js";

@TestClass
export class SocketProbeTests {
  @TestMethod
  @TestData("random")
  @TestData("fixed")
  public async countsConnectionsThatFail(ports: string): Promise<void> {
    const started = ElectronMainFixture.start("socket-probe-main.fixture.js", ["--no-sandbox", "--ozone-platform=headless", ports]);
    try {
      Assert.areEqual(0, await started.endAsync(35_000, "The connections"), started.text.errors);
      console.log(started.text.output.trim());
    }
    finally {
      started.process.kill("SIGKILL");
    }
  }
}
