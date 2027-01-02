/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewMenuAction } from "@noldova/desktop.protocol";

@TestClass
export class WebViewMenuActionTests {
  @TestMethod
  public namesEveryValueByItsMember(): void {
    Assert.areEqual("Undo,Redo,Cut,Copy,Paste,PasteAndMatchStyle,Delete,SelectAll,ReplaceMisspelling,AddToDictionary,SaveImage,CopyImage,"
      + "PlayMedia,PauseMedia,MuteMedia,UnmuteMedia,LoopMedia,StopLoopingMedia,ShowMediaControls,HideMediaControls,OpenPictureInPicture,Inspect",
      Object.values(WebViewMenuAction).join(","));
  }
}
