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
  @TestData("none", true)
  @TestData("open-sites-without-sandbox", true)
  @TestData("no-sandbox", false)
  @TestData("no-sandbox,open-sites-without-sandbox", true)
  public isOpenWithTheSandboxOnOrWhenStartedWithTheSwitchForIt(switches: string, isOpen: boolean): void {
    const app = new FakeApplicationHost(true, true);
    for (const name of switches.split(","))
      app.switches.set(name, String.empty);

    Assert.areEqual(isOpen, SiteGate.read(app.commandLine, () => false).isOpen);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public offersADebianPackageOnlyWhereItsProgramIs(hasProgram: boolean): void {
    const read: string[] = [];

    const gate = SiteGate.read(new FakeApplicationHost(true, true).commandLine, t => {
      read.push(t);
      return hasProgram;
    });

    Assert.areEqual(hasProgram, gate.offersDebianPackage);
    Assert.areEqual("/usr/bin/dpkg", read.join(","));
  }
}
