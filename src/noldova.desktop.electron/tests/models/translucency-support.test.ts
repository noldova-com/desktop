/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { TranslucencySupport } from "../../src/models/translucency-support.js";

@TestClass
export class TranslucencySupportTests {
  @TestMethod
  @TestData("win32", "10.0.22621", "", true)
  @TestData("win32", "10.0.26100", "", true)
  @TestData("win32", "10.0.22000", "", false)
  @TestData("win32", "10.0.19045", "", false)
  @TestData("win32", "10.0", "", false)
  @TestData("darwin", "24.6.0", "", true)
  @TestData("linux", "6.8.0", "wayland", true)
  @TestData("linux", "6.8.0", "x11", false)
  @TestData("linux", "6.8.0", "", false)
  @TestData("freebsd", "14.1", "wayland", false)
  public offersTranslucencyOnlyWhereTheSystemDrawsIt(platform: string, systemVersion: string, session: string, expected: boolean): void {
    const env: NodeJS.ProcessEnv = session === "" ? {} : { XDG_SESSION_TYPE: session };

    Assert.areEqual(expected, TranslucencySupport.isAvailable(platform, systemVersion, env));
  }
}
