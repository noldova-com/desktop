/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import { QualifiedName } from "./qualified-name.js";

export class ShellMethods {
  public static readonly stop: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.stopMember);
  public static readonly moveAside: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.moveAsideMember);
  public static readonly modules: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.modulesMember);
  public static readonly switchesHandled: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.switchesHandledMember);
  public static readonly work: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.workMember);
  public static readonly awake: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.awakeMember);
  public static readonly launcherEntries: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.launcherEntriesMember);
  public static readonly programs: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.programsMember);
  public static readonly update: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.updateMember);
  public static readonly updateSaved: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.updateSavedMember);
  public static readonly quit: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.quitMember);
  public static readonly quitAnswered: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.quitAnsweredMember);
  public static readonly commands: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.commandsMember);
  public static readonly runCommand: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.runCommandMember);
  public static readonly notifications: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.notificationsMember);
  public static readonly postNotification: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.postNotificationMember);
  public static readonly dismissNotification: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.dismissNotificationMember);
  public static readonly markNotificationsRead: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.markNotificationsReadMember);
  public static readonly clearNotifications: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.clearNotificationsMember);
  public static readonly readWindowBounds: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.readWindowBoundsMember);
  public static readonly writeWindowBounds: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.writeWindowBoundsMember);
  public static readonly readWindowLayout: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.readWindowLayoutMember);
  public static readonly writeWindowLayout: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.writeWindowLayoutMember);
  public static readonly writeWindowLayouts: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.writeWindowLayoutsMember);
  public static readonly forgetWindowState: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.forgetWindowStateMember);
  public static readonly settings: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.settingsMember);
  public static readonly readSetting: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.readSettingMember);
  public static readonly setSetting: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.setSettingMember);
  public static readonly resetSetting: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.resetSettingMember);
  public static readonly recentCommands: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.recentCommandsMember);
  public static readonly recordCommand: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.recordCommandMember);
  public static readonly windowClosed: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.windowClosedMember);
  public static readonly windowKeys: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.windowKeysMember);
  public static readonly grantFile: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.grantFileMember);
  public static readonly discardFileGrants: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.discardFileGrantsMember);
  public static readonly endFileGrants: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.endFileGrantsMember);
  public static readonly resolveFileShare: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.resolveFileShareMember);
  public static readonly webViewAnswered: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.webViewAnsweredMember);
  public static readonly webViewEvents: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.webViewEventsMember);
  public static readonly readWebViewBlockedPorts: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.readWebViewBlockedPortsMember);
  public static readonly microphone: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.microphoneMember);
  public static readonly webViewPortsBlocked: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.webViewPortsBlockedMember);
  public static readonly webViewFilterRequests: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.webViewFilterRequestsMember);
  public static readonly webViewFilterAnswer: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.webViewFilterAnswerMember);
  public static readonly webViewInjectRequest: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.webViewInjectRequestMember);
  public static readonly saveSecret: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.saveSecretMember);
  public static readonly removeSecret: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.removeSecretMember);
  public static readonly restoreDatabase: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.restoreDatabaseMember);
  public static readonly secretStatus: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.secretStatusMember);
  public static readonly secretAnswered: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.secretAnsweredMember);
  public static readonly trashAnswered: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.trashAnsweredMember);
  public static readonly agentControl: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.agentControlMember);
  public static readonly appWindowsChanged: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.appWindowsChangedMember);
  public static readonly appShortcutsChanged: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.appShortcutsChangedMember);
  public static readonly mainWindowChanged: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.mainWindowChangedMember);
  public static readonly mainWindow: QualifiedName = new QualifiedName(Resources.shellOwner, Resources.mainWindowMember);
}
