/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewEventKind } from "@noldova/desktop.protocol";

@TestClass
export class WebViewEventKindTests {
  @TestMethod
  public namesEveryKindByItsMember(): void {
    Assert.areEqual("Opened,Closed,State,LoadFailed,NavigationRefused,LinkPressed,PageUsed,FrameNavigationRefused,PopUpRefused,Crashed,ProfileCleared,RequestRefused,PermissionRequested,PermissionSettled,AppLinkRequested,AppLinkSettled,SignInRequested,SignInSettled,SoundChanged,PermissionUsed,DevicesEnded,FilesGiven,NewWindowRequested,Protocol,Dropped,Key,WatchedKey,History,Zoom,Found,Favicon,Controlled,FullScreen,Download,DownloadsRunning,ContextMenu,DeveloperTools,PictureInPicture,SecurityKeyRequested,SecurityKeySettled", Object.values(WebViewEventKind).join(","));
  }
}
