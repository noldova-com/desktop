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
  @TestData(false, false, false)
  @TestData(true, false, true)
  @TestData(false, true, true)
  @TestData(true, true, true)
  public isActiveWithEitherSetting(blocksCookies: boolean, sendsSignal: boolean, isActive: boolean): void {
    Assert.areEqual(isActive, new WebViewPrivacyControls(blocksCookies, sendsSignal).isActive);
  }

  @TestMethod
  @TestData(false, false)
  @TestData(true, false)
  @TestData(false, true)
  @TestData(true, true)
  public equalsOnlyControlsWithBothSettingsTheSameAndNeverNull(blocksCookies: boolean, sendsSignal: boolean): void {
    const controls = new WebViewPrivacyControls(blocksCookies, sendsSignal);

    Assert.isTrue(controls.equals(new WebViewPrivacyControls(blocksCookies, sendsSignal)));
    Assert.isFalse(controls.equals(new WebViewPrivacyControls(!blocksCookies, sendsSignal)));
    Assert.isFalse(controls.equals(new WebViewPrivacyControls(blocksCookies, !sendsSignal)));
    Assert.isFalse(controls.equals(null));
  }

  @TestMethod
  public noneHasNeitherSettingAndIsNotNull(): void {
    Assert.isFalse(WebViewPrivacyControls.none.isActive);
    Assert.isTrue(WebViewPrivacyControls.none.equals(new WebViewPrivacyControls(false, false)));
    Assert.isFalse(WebViewPrivacyControls.none.equals(null));
  }
}
