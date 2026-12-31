/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewSleepAnswer } from "@noldova/desktop.protocol";

@TestClass
export class WebViewSleepAnswerTests {
  @TestMethod
  public namesEveryAnswerByItsMember(): void {
    Assert.areEqual("Asleep,Shown,NoSession,NoPage,Sound,PictureInPicture,DevicesInUse,Sending,PopUp,Question,DeveloperTools,UnsavedPdf,TypedText,SavedPage,RefusesToClose,Unclear", Object.values(WebViewSleepAnswer).join(","));
  }
}
