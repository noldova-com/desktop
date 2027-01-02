/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export enum WebViewFailureKind {
  NotOwned = "NotOwned",
  NotAllowed = "NotAllowed",
  ShortcutRefused = "ShortcutRefused",
  ClipboardRefused = "ClipboardRefused",
  TimedOut = "TimedOut",
  TooLarge = "TooLarge",
  ViewClosed = "ViewClosed",
  Crashed = "Crashed",
  ProfileCleared = "ProfileCleared",
  Unavailable = "Unavailable",
  DevicesInUse = "DevicesInUse",
  UnsavedPdf = "UnsavedPdf",
  PagePaused = "PagePaused",
  Protocol = "Protocol",
  NetworkReopenRequired = "NetworkReopenRequired"
}
