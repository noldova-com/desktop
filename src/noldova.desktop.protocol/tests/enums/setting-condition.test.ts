/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { SettingCondition } from "@noldova/desktop.protocol";

@TestClass
export class SettingConditionTests {
  @TestMethod
  public namesEveryConditionByItsMember(): void {
    Assert.areEqual("PermissionsModule,NoBrowserModule,BrowserModule,SettingDefault", Object.values(SettingCondition).join(","));
  }
}
