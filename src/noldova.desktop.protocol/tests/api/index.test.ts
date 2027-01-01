/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as api from "@noldova/desktop.protocol";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

@TestClass
export class ProtocolApiTests {
  @TestMethod
  public exportsTheCompleteCatalog(): void {
    const exportNames = [
      "AgentControlState", "AppShortcut", "AppShortcutList", "AppWindow", "AppWindowList", "BuildIdentity", "Cancel", "CommandInfo", "CommandList", "CommandRun", "DatePattern", "DesktopProtocolException", "EditAction", "Event", "Failure", "FailureCode", "FileGrant", "FileGrantsDiscard", "FileGrantsEnded", "FileShareResolve", "FrameReader", "FrameWriter", "Handshake", "KeptRuntime", "KeptText", "KeyChord", "KeyName", "KeyText", "LauncherEntry", "LauncherReport", "LinkPolicy", "MainWindow", "MicrophoneEvent", "MicrophoneEventKind", "MicrophoneReceiverLost", "ModuleState", "ModuleStatus", "ModuleStatusList", "Notification", "NotificationAction", "NotificationBroadcast",
      "NotificationList", "NotificationPost", "NotificationReference", "NotificationState", "NotificationSeverity", "NotificationsQuery", "PreShellData", "ProgramStatus", "ProgramStatusList",
      "ProtocolException", "QualifiedName", "QuitAnswer", "QuitAnswered", "QuitReport", "QuitResult", "RecentCommandUse", "RecentCommands", "RecentCommandsQuery", "Request", "Response", "RestoreDatabaseRequest", "RunningWork", "RuntimeHandover", "SecretAction", "SecretAnswered", "SecretCommand", "SecretFailureKind", "SecretFailureReason", "SecretFailures", "SecretReference", "SecretValue", "SettingChange", "SettingCondition", "SettingDefinition", "SettingEntry", "SettingKey", "SettingKind", "SettingLocality", "SettingMatch", "SettingOption",
      "SettingScope", "SettingType", "SettingValue", "SettingsQuery", "SettingsSnapshot", "ShellClients", "ShellEvents", "ShellKeys", "ShellMethods", "ShellNotifications", "StopPolicy", "StopRequest", "TrashAnswered", "TrashCommand", "TrashFailureKind", "UpdateAnnouncement", "UpdateProcess", "UpdateReady", "UpdateRequest", "UpdateSaved", "WaitingItem", "WebViewAction", "WebViewAnswered", "WebViewBlockedPorts", "WebViewBrowser", "WebViewCommand", "WebViewContextMenu", "WebViewCutAddress", "WebViewDataKind", "WebViewDeclaration", "WebViewDocument", "WebViewDownload", "WebViewDownloadAction", "WebViewDownloadFailure", "WebViewDownloadPermit", "WebViewDownloadRules", "WebViewDownloadState", "WebViewDownloads", "WebViewEvent", "WebViewEventKind", "WebViewEvents", "WebViewFailure", "WebViewFailureKind", "WebViewFilterDeclaration", "WebViewHistoryKeys", "WebViewHistoryRules", "WebViewInfo", "WebViewInjection", "WebViewKey", "WebViewKeyAccount", "WebViewMenuAction", "WebViewMenuMedia", "WebViewMethod", "WebViewNavigation", "WebViewNavigationKind", "WebViewPane", "WebViewParameter", "WebViewRequest", "WebViewResourceType", "WebViewSleepAnswer", "WebViewVerdict", "WebViewWatchedKey", "WindowAction", "WindowClosed", "WindowKeyList", "WindowStateKey", "WindowStateValue", "WindowStateWrite", "WindowStateWrites", "WireContract", "WireDecoder", "WireMessage", "WireMessageKind", "WorkCount", "WorkKind", "WorkReport", "WorkToStop", "WebViewPrivacy", "WebViewPrivacyDeclaration", "WebViewReferrer", "WebViewThirdPartyCookies", "WebViewCertificateProblem", "WebViewToolsDock", "WebViewPermission", "WebViewPermissionAnswer", "WebViewPermissionSetting", "WebViewSitePermission", "WebViewZooms"
    ];

    Assert.areEqual(exportNames.sort().join(","), Object.keys(api).sort().join(","));
  }
}
