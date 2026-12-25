/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { SiteGate } from "../../src/services/site-gate.js";
import { FakeApplicationHost } from "../fixtures/fake-application-host.fixture.js";

@TestClass
export class SiteGateTests {
  @TestMethod
  @TestData(false, false)
  @TestData(false, true)
  @TestData(true, false)
  @TestData(true, true)
  public isOpenOnlyWithTheSandboxOnAndOffersADebianPackageOnlyWhereItsProgramIs(isSandboxOff: boolean, hasProgram: boolean): void {
    const app = new FakeApplicationHost(true, true);
    const read: string[] = [];
    if (isSandboxOff)
      app.switches.set("no-sandbox", String.empty);

    const gate = SiteGate.read(app.commandLine, t => {
      read.push(t);
      return hasProgram;
    });

    Assert.areEqual(!isSandboxOff, gate.isOpen);
    Assert.areEqual(hasProgram, gate.offersDebianPackage);
    Assert.areEqual("/usr/bin/dpkg", read.join(","));
  }

  @TestMethod
  public async opensOnceThePersonChoosesAndStaysOpen(): Promise<void> {
    const gate = new SiteGate(false);
    const before = gate.isOpen;

    gate.open();
    gate.open();
    await gate.opened;

    Assert.isFalse(before);
    Assert.isTrue(gate.isOpen);
  }
}
