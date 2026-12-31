/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export enum StartupStateKind {
  Connecting = "Connecting",
  Closing = "Closing",
  PreShellData = "PreShellData",
  WorkInProgress = "WorkInProgress",
  WaitingForWork = "WaitingForWork",
  NewerBuild = "NewerBuild",
  LeftoverRuntime = "LeftoverRuntime",
  KeyFolderNotPrivate = "KeyFolderNotPrivate",
  KeyFolderOfAnotherAccount = "KeyFolderOfAnotherAccount",
  Failed = "Failed",
  Updating = "Updating",
  Ready = "Ready"
}
