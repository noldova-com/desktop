/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewAction } from "@noldova/desktop.protocol";

@TestClass
export class WebViewActionTests {
  @TestMethod
  public namesEveryActionByItsMember(): void {
    Assert.areEqual("List,Navigate,Back,Forward,Reload,Stop,SetAllowedOrigins,SetPublicNavigation,ClearProfile,Send,SetControlled,LeaveFullScreen,SetFiltered,SetPrivacy,ClearSiteData,FindStoredSites,RemoveKeptEntries,SetDownloads", Object.values(WebViewAction).join(","));
  }
}
