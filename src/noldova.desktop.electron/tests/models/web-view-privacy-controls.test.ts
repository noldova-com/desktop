/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewPrivacyControls } from "../../src/models/web-view-privacy-controls.js";

@TestClass
export class WebViewPrivacyControlsTests {
  @TestMethod
  @TestData(false, false, null, false)
  @TestData(true, false, null, true)
  @TestData(false, true, null, true)
  @TestData(false, false, "void 0;", true)
  @TestData(true, true, "void 0;", true)
  public isActiveWithAnySettingAndReachesWorkersWithAScript(blocksCookies: boolean, sendsSignal: boolean, script: string | null, isActive: boolean): void {
    const controls = new WebViewPrivacyControls(blocksCookies, sendsSignal, script, script);

    Assert.areEqual(isActive, controls.isActive);
    Assert.areEqual(!Object.isNull(script), controls.reachesWorkers);
  }

  @TestMethod
  @TestData(false, false)
  @TestData(true, false)
  @TestData(false, true)
  @TestData(true, true)
  public equalsOnlyControlsWithAllSettingsTheSameAndNeverNull(blocksCookies: boolean, sendsSignal: boolean): void {
    const controls = new WebViewPrivacyControls(blocksCookies, sendsSignal, null, null);

    Assert.isTrue(controls.equals(new WebViewPrivacyControls(blocksCookies, sendsSignal, null, null)));
    Assert.isFalse(controls.equals(new WebViewPrivacyControls(!blocksCookies, sendsSignal, null, null)));
    Assert.isFalse(controls.equals(new WebViewPrivacyControls(blocksCookies, !sendsSignal, null, null)));
    Assert.isFalse(controls.equals(new WebViewPrivacyControls(blocksCookies, sendsSignal, "void 0;", "void 0;")));
    Assert.isFalse(controls.equals(null));
  }

  @TestMethod
  public noneHasNoSettingAndIsNotNull(): void {
    Assert.isFalse(WebViewPrivacyControls.none.isActive);
    Assert.isTrue(WebViewPrivacyControls.none.equals(new WebViewPrivacyControls(false, false, null, null)));
    Assert.isFalse(WebViewPrivacyControls.none.equals(null));
  }
}
