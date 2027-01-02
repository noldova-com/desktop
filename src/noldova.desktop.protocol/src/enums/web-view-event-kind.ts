/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export enum WebViewEventKind {
  Opened = "Opened",
  Closed = "Closed",
  State = "State",
  LoadFailed = "LoadFailed",
  NavigationRefused = "NavigationRefused",
  LinkPressed = "LinkPressed",
  PageUsed = "PageUsed",
  FrameNavigationRefused = "FrameNavigationRefused",
  PopUpRefused = "PopUpRefused",
  Crashed = "Crashed",
  ProfileCleared = "ProfileCleared",
  RequestRefused = "RequestRefused",
  PermissionRequested = "PermissionRequested",
  PermissionSettled = "PermissionSettled",
  AppLinkRequested = "AppLinkRequested",
  AppLinkSettled = "AppLinkSettled",
  SignInRequested = "SignInRequested",
  SignInSettled = "SignInSettled",
  SoundChanged = "SoundChanged",
  PermissionUsed = "PermissionUsed",
  DevicesEnded = "DevicesEnded",
  FilesGiven = "FilesGiven",
  NewWindowRequested = "NewWindowRequested",
  Protocol = "Protocol",
  Dropped = "Dropped",
  Key = "Key",
  WatchedKey = "WatchedKey",
  History = "History",
  Zoom = "Zoom",
  Found = "Found",
  Favicon = "Favicon",
  Controlled = "Controlled",
  FullScreen = "FullScreen",
  Download = "Download",
  DownloadsRunning = "DownloadsRunning",
  ContextMenu = "ContextMenu",
  DeveloperTools = "DeveloperTools",
  PictureInPicture = "PictureInPicture",
  SecurityKeyRequested = "SecurityKeyRequested",
  SecurityKeySettled = "SecurityKeySettled"
}
