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
  @TestData(false, null, null, false)
  @TestData(true, null, null, true)
  @TestData(false, "signal;", null, true)
  @TestData(false, null, "void 0;", true)
  @TestData(true, "signal;", "void 0;", true)
  public isActiveWithAnySettingAndReachesWorkersWithAScript(blocksCookies: boolean, signal: string | null, script: string | null, isActive: boolean): void {
    const controls = new WebViewPrivacyControls(blocksCookies, signal, script, script);

    Assert.areEqual(isActive, controls.isActive);
    Assert.areEqual(!Object.isNull(script), controls.reachesWorkers);
    Assert.areEqual(!Object.isNull(signal), controls.sendsSignal);
  }

  @TestMethod
  @TestData(false, null)
  @TestData(true, null)
  @TestData(false, "signal;")
  @TestData(true, "signal;")
  public equalsOnlyControlsWithAllSettingsTheSameAndNeverNull(blocksCookies: boolean, signal: string | null): void {
    const controls = new WebViewPrivacyControls(blocksCookies, signal, null, null);

    Assert.isTrue(controls.equals(new WebViewPrivacyControls(blocksCookies, signal, null, null)));
    Assert.isFalse(controls.equals(new WebViewPrivacyControls(!blocksCookies, signal, null, null)));
    Assert.isFalse(controls.equals(new WebViewPrivacyControls(blocksCookies, "other;", null, null)));
    Assert.isFalse(controls.equals(new WebViewPrivacyControls(blocksCookies, signal, "void 0;", "void 0;")));
    Assert.isFalse(controls.equals(null));
  }

  @TestMethod
  public noneHasNoSettingAndIsNotNull(): void {
    Assert.isFalse(WebViewPrivacyControls.none.isActive);
    Assert.isTrue(WebViewPrivacyControls.none.equals(new WebViewPrivacyControls(false, null, null, null)));
    Assert.isFalse(WebViewPrivacyControls.none.equals(null));
  }
}
