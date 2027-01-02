/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { RmOptions } from "node:fs";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { FailureCode, type IKeyStroke, ShellClients, ShellMethods, WebViewAction, WebViewCertificateProblem, WebViewResourceType, WebViewToolsDock, type WorkCount } from "@noldova/desktop.protocol";
import { ProductInfo, ProductTrayItem } from "@noldova/desktop.runtime";
import type { KeyboardInputEvent, MouseInputEvent, WebPreferences } from "electron";

import { CommandLineResources } from "./command-line.resources.js";
import { MainProcessFailureKind } from "./enums/main-process-failure-kind.js";
import { QuitChoice } from "./enums/quit-choice.js";
import { WebViewBoxKind } from "./enums/web-view-box-kind.js";
import { WebViewKeyNote } from "./enums/web-view-key-note.js";
import { WebViewVideoNote } from "./enums/web-view-video-note.js";
import type { IPreloadChannels } from "./interfaces/i-preload-channels.js";
import type { IWebViewKeyEvent } from "./interfaces/i-web-view-key-event.js";
import type { IWebViewMouseEvent } from "./interfaces/i-web-view-mouse-event.js";
import { WebViewKeyModifier } from "./models/web-view-key-modifier.js";

export class Resources {
  public static readonly otherCopyHoldsDirectory: string = "Another copy of the app is using this folder. Close it before updating so this copy can stop its terminals.";
  public static readonly olderTerminalsHoldUpdate: string = "Terminals of an earlier version may still be running. Restart the computer, then update.";
  public static readonly terminalsOpenedMeanwhile: string = "A terminal was opened while the update was getting ready. Try again.";
  public static readonly preventAppSuspension: "prevent-app-suspension" = "prevent-app-suspension";
  public static readonly folderSeparator: string = "/";
  public static readonly restartErrorFile: string = "update-restart.log";
  public static readonly installerErrorFile: string = "update-installer.log";
  public static readonly okButton: string = "OK";
  public static readonly linuxOkButton: string = "_OK";
  public static readonly updateStoppedBeforeHandoff: string = "An update stopped before its handoff, so its launch barrier was removed.";
  public static readonly updateBarrierCleared: string = "The person chose to open the application after an unfinished update, so its launch barrier was removed.";
  public static readonly checkoutHashAlgorithm: string = "sha256";
  public static readonly hexEncoding: "hex" = "hex";
  public static readonly checkoutHashLength: number = 8;
  public static readonly idSeparator: string = ".";
  public static readonly relaunchArgumentPrefixes: readonly string[] = ["--data-dir=", "--user-data-dir=", "--device-dir="];
  public static readonly appIdParameter: string = "appId";
  public static readonly iconPathParameter: string = "iconPath";
  public static readonly relaunchCommandParameter: string = "relaunchCommand";
  public static readonly readyChannel: string = "desktop:ready";
  public static readonly menuBarChannel: string = "desktop:menuBar";
  public static readonly menuCommandChannel: string = "desktop:menuCommand";
  public static readonly editChannel: string = "desktop:edit";
  public static readonly appearanceChannel: string = "desktop:appearance";
  public static readonly closeRequestChannel: string = "desktop:closeRequest";
  public static readonly closeAnswerChannel: string = "desktop:closeAnswer";
  public static readonly closeHoldChannel: string = "desktop:closeHold";
  public static readonly setUnsavedTextChannel: string = "desktop:setUnsavedText";
  public static readonly keepTextsChannel: string = "desktop:keepTexts";
  public static readonly readKeptTextsChannel: string = "desktop:readKeptTexts";
  public static readonly forgetKeptTextChannel: string = "desktop:forgetKeptText";
  public static readonly updateSaveRequestChannel: string = "desktop:updateSaveRequest";
  public static readonly updateSaveAnswerChannel: string = "desktop:updateSaveAnswer";
  public static readonly takeSwitchTurnChannel: string = "desktop:takeSwitchTurn";
  public static readonly startTurnOffChannel: string = "desktop:startTurnOff";
  public static readonly saveModulesChannel: string = "desktop:saveModules";
  public static readonly commitSwitchChannel: string = "desktop:commitSwitch";
  public static readonly endSwitchTurnChannel: string = "desktop:endSwitchTurn";
  public static readonly applySwitchChannel: string = "desktop:applySwitch";
  public static readonly noteSwitchAppliedChannel: string = "desktop:noteSwitchApplied";
  public static readonly switchAppliedLimit: number = 5_000;
  public static readonly readInputHoldChannel: string = "desktop:readInputHold";
  public static readonly noteLateTextChannel: string = "desktop:noteLateText";
  public static readonly showTurnOffChannel: string = "desktop:showTurnOff";
  public static readonly startupStateChannel: string = "desktop:startupState";
  public static readonly readStartupChannel: string = "desktop:readStartup";
  public static readonly startupActionChannel: string = "desktop:startupAction";
  public static readonly readLayoutChannel: string = "desktop:readLayout";
  public static readonly writeLayoutChannel: string = "desktop:writeLayout";
  public static readonly layoutMiddleField: string = "middle";
  public static readonly layoutDocksField: string = "docks";
  public static readonly layoutDocumentField: string = "document";
  public static readonly requestChannel: string = "desktop:request";
  public static readonly cancelRequestChannel: string = "desktop:cancelRequest";
  public static readonly pageChannel: string = "desktop:page";
  public static readonly runtimeEventChannel: string = "desktop:runtimeEvent";
  public static readonly readBuildChannel: string = "desktop:readBuild";
  public static readonly startupPhaseChannel: string = "desktop:startupPhase";
  public static readonly startupLogOpened: string = "log opened";
  public static readonly startupInstanceLockHeld: string = "single-instance lock held";
  public static readonly startupInstallFolderChecked: string = "install folder checked";
  public static readonly startupServicesCreated: string = "services created";
  public static readonly startupBarrierPassed: string = "update barrier passed";
  public static readonly startupRuntimeStartBegun: string = "runtime start begun";
  public static readonly startupElectronReady: string = "Electron ready";
  public static readonly startupWindowsOpened: string = "windows opened";
  public static readonly startupWindowSource: string = "the window";
  public static readonly startupPhaseLimit: number = 200;
  public static readonly startupPhaseLength: number = 100;
  public static readonly copyTextChannel: string = "desktop:copyText";
  public static readonly openLogFolderChannel: string = "desktop:openLogFolder";
  public static readonly openBackupsFolderChannel: string = "desktop:openBackupsFolder";
  public static readonly openLicensesChannel: string = "desktop:openLicenses";
  public static readonly licensesFolder: string = "licenses";
  public static readonly copyDetailsChannel: string = "desktop:copyDetails";
  public static readonly openLinkChannel: string = "desktop:openLink";
  public static readonly openFileChannel: string = "desktop:openFile";
  public static readonly showInFolderChannel: string = "desktop:showInFolder";
  public static readonly webViewOpenChannel: string = "desktop:webViewOpen";
  public static readonly webViewAttachChannel: string = "desktop:webViewAttach";
  public static readonly webViewNavigateChannel: string = "desktop:webViewNavigate";
  public static readonly webViewActChannel: string = "desktop:webViewAct";
  public static readonly webViewCloseChannel: string = "desktop:webViewClose";
  public static readonly webViewPageCheckChannel: string = "desktop:webViewPageCheck";
  public static readonly webViewSleepChannel: string = "desktop:webViewSleep";
  public static readonly webViewMoveLossesChannel: string = "desktop:webViewMoveLosses";
  public static readonly webViewMoveReadLimit: number = 3;
  public static readonly activeDownloadsChannel: string = "desktop:activeDownloads";
  public static readonly webViewPanesChannel: string = "desktop:webViewPanes";
  public static readonly webViewKeepChannel: string = "desktop:webViewKeep";
  public static readonly fileOriginStorageChannel: string = "desktop:fileOriginStorage";
  public static readonly fileOriginStorageFile: string = "./file-origin-storage.js";
  public static readonly windowStorageKeptChannel: string = "desktop:windowStorageKept";
  public static readonly windowStorageFile: string = "window-storage.json";
  public static readonly windowStorageKeptField: string = "isKept";
  public static readonly windowStorageNotKept: string =
    "The window's page asked again for the localStorage keys it had already taken from file://, so its localStorage didn't keep what it had stored, or couldn't be read.";
  public static readonly fileOriginStorageNotList: string = "The window session's file:// localStorage didn't read as a list.";
  public static readonly webViewExpectChannel: string = "desktop:webViewExpect";
  public static readonly shortcutClosePopUp: string = "closePopUp";
  public static readonly shortcutWaiting: string = "waiting";
  public static readonly popUpHintSeparator: string = " — ";
  public static readonly shortcutHintSuffix: string = ", …";
  public static readonly webViewShortcutsChannel: string = "desktop:webViewShortcuts";
  public static readonly appShortcutsChannel: string = "desktop:appShortcuts";
  public static readonly webViewEventChannel: string = "desktop:webViewEvent";
  public static readonly webViewShortcutChannel: string = "desktop:webViewShortcut";
  public static readonly webViewShortcutAnswerChannel: string = "desktop:webViewShortcutAnswer";
  public static readonly webViewInputChannel: string = "desktop:webViewInput";
  public static readonly historyPressChannel: string = "desktop:historyPress";
  public static readonly webViewFocusReleaseChannel: string = "desktop:webViewFocusRelease";
  public static readonly webViewPressChannel: string = "desktop:webViewPress";
  public static readonly webViewDismissalChannel: string = "desktop:webViewDismissal";
  public static readonly webViewLinkChannel: string = "desktop:webViewLink";
  public static readonly webViewShownChannel: string = "desktop:webViewShown";
  public static readonly webViewSelectedChannel: string = "desktop:webViewSelected";
  public static readonly webViewBoxChannel: string = "desktop:webViewBox";
  public static readonly webViewZoomChannel: string = "desktop:webViewZoom";
  public static readonly webViewDownloadsChannel: string = "desktop:webViewDownloads";
  public static readonly webViewDownloadActChannel: string = "desktop:webViewDownloadAct";
  public static readonly webViewDownloadsSetChannel: string = "desktop:webViewDownloadsSet";
  public static readonly webViewPermissionAnswerChannel: string = "desktop:webViewPermissionAnswer";
  public static readonly webViewSecurityKeyAnswerChannel: string = "desktop:webViewSecurityKeyAnswer";
  public static readonly webViewPermissionsChannel: string = "desktop:webViewPermissions";
  public static readonly webViewPermissionSetChannel: string = "desktop:webViewPermissionSet";
  public static readonly webViewPermissionsClearChannel: string = "desktop:webViewPermissionsClear";
  public static readonly webViewAppLinkAnswerChannel: string = "desktop:webViewAppLinkAnswer";
  public static readonly webViewMuteChannel: string = "desktop:webViewMute";
  public static readonly webViewUntrustedOpenChannel: string = "desktop:webViewUntrustedOpen";
  public static readonly webViewSignInAnswerChannel: string = "desktop:webViewSignInAnswer";
  public static readonly webViewMenuActChannel: string = "desktop:webViewMenuAct";
  public static readonly webViewMenuLeaveChannel: string = "desktop:webViewMenuLeave";
  public static readonly webViewFindChannel: string = "desktop:webViewFind";
  public static readonly developerToolsOpenChannel: string = "desktop:developerToolsOpen";
  public static readonly developerToolsCloseChannel: string = "desktop:developerToolsClose";
  public static readonly webViewPasteChannel: string = "desktop:webViewPaste";
  public static readonly developerToolsLookChannel: string = "desktop:developerToolsLook";
  public static readonly developerToolsPlaceChannel: string = "desktop:developerToolsPlace";
  public static readonly developerToolsPictureTurns: number = 10;
  public static readonly developerToolsPictureWait: number = 30;
  public static readonly developerToolsPartChannel: string = "desktop:developerToolsPart";
  public static readonly developerToolsPartWait: number = 300;
  public static readonly developerToolsMetrics: "Emulation.setDeviceMetricsOverride" = "Emulation.setDeviceMetricsOverride";
  public static readonly developerToolsPictureChannel: string = "desktop:developerToolsPicture";
  public static readonly developerToolsShareChannel: string = "desktop:developerToolsShare";
  public static readonly layerPlaceChannel: string = "desktop:layerPlace";
  public static readonly microphonePlaceChannel: string = "desktop:microphonePlace";
  public static readonly microphoneStopChannel: string = "desktop:microphoneStop";
  public static readonly readMicrophoneChannel: string = "desktop:readMicrophone";
  public static readonly microphoneStateChannel: string = "desktop:microphoneState";
  public static readonly microphoneLevelChannel: string = "desktop:microphoneLevel";
  public static readonly microphoneOpenedChannel: string = "desktop:microphoneOpened";
  public static readonly microphoneSoundChannel: string = "desktop:microphoneSound";
  public static readonly microphoneFailedChannel: string = "desktop:microphoneFailed";
  public static readonly microphoneConsentFile: string = "microphone.json";
  public static readonly receiverField: string = "receiver";
  public static readonly ownerField: string = "owner";
  public static readonly deviceFolderOwnerHash: string = "sha256";
  public static readonly lockScreenEvent: "lock-screen" = "lock-screen";
  public static readonly suspendEvent: "suspend" = "suspend";
  public static readonly microphoneScheme: string = "desktop-microphone";
  public static readonly microphoneAddress: string = "desktop-microphone://listener/";
  public static readonly microphonePage: string = "<!doctype html><title>Microphone</title>";
  public static readonly microphonePageHeaders: Readonly<Record<string, string>> = { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'" };
  public static readonly microphonePreloadFile: string = "../microphone-preload.cjs";
  public static readonly microphonePermission: string = "media";
  public static readonly microphoneMediaTypes: string = "audio";
  public static readonly microphoneElsewhere: string = "Elsewhere";
  public static readonly microphoneButtonLimit: number = 64;
  public static readonly microphoneButtonSettleTime: number = 1000;
  public static readonly microphoneTimeLimit: number = 300_000;
  public static readonly microphoneUnansweredLimit: number = 30;
  public static readonly microphoneSampleBytes: number = 2;
  public static readonly microphoneLoudest: number = 32_768;
  public static readonly touchTypes: readonly string[] = ["touchStart", "touchMove", "touchEnd", "touchCancel"];
  public static readonly isEmptyField: string = "isEmpty";
  public static readonly globalXField: string = "globalX";
  public static readonly globalYField: string = "globalY";
  public static readonly coveredAreasChannel: string = "desktop:coveredAreas";
  public static readonly webViewZoomMode: string = "isolated";
  public static readonly webViewAutoplayPolicy: "document-user-activation-required" = "document-user-activation-required";
  public static readonly webViewFreeAutoplayPolicy: "no-user-gesture-required" = "no-user-gesture-required";
  public static readonly webViewZoomMinimum: number = 0.25;
  public static readonly webViewZoomMaximum: number = 5;
  public static readonly webViewFindTimeout: number = 10_000;
  public static readonly webViewDeclinedKeyTimeout: number = 1000;
  public static readonly copyButtons: IWebViewKeyEvent["modifiers"] = ["leftbuttondown", "middlebuttondown", "rightbuttondown"];
  public static readonly firstDeclinedCopy: IWebViewKeyEvent["modifiers"] = ["leftbuttondown", "middlebuttondown"];
  public static readonly secondDeclinedCopy: IWebViewKeyEvent["modifiers"] = ["leftbuttondown", "rightbuttondown"];
  public static readonly thirdDeclinedCopy: IWebViewKeyEvent["modifiers"] = Resources.copyButtons;
  public static readonly declinedCopies: readonly IWebViewKeyEvent["modifiers"][] = [Resources.firstDeclinedCopy, Resources.secondDeclinedCopy, Resources.thirdDeclinedCopy];
  public static readonly relayedCopy: IWebViewKeyEvent["modifiers"] = ["middlebuttondown", "rightbuttondown"];
  public static readonly deadKey: string = "Dead";
  public static readonly composedKey: string = "Process";
  public static readonly webViewZoomSteps: readonly number[] = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
  public static readonly webViewZoomKeys: ReadonlyMap<string, number> = new Map([
    ["Equal", 1], ["NumpadAdd", 1], ["=", 1], ["+", 1], ["Minus", -1], ["NumpadSubtract", -1], ["-", -1], ["Digit0", 0], ["Numpad0", 0], ["0", 0]
  ]);
  public static readonly zoomInDirection: string = "in";
  public static readonly zoomOutDirection: string = "out";
  public static readonly webViewFindNext: string = "next";
  public static readonly webViewFindPrevious: string = "previous";
  public static readonly clearSelection: "clearSelection" = "clearSelection";
  public static readonly foundInPageEvent: "found-in-page" = "found-in-page";
  public static readonly zoomChangedEvent: "zoom-changed" = "zoom-changed";
  public static readonly consoleMessageEvent: "console-message" = "console-message";
  public static readonly pageFaviconUpdatedEvent: "page-favicon-updated" = "page-favicon-updated";
  public static readonly updateTargetUrlEvent: "update-target-url" = "update-target-url";
  public static readonly imageField: string = "image";
  public static readonly factorField: string = "factor";
  public static readonly bySiteField: string = "bySite";
  public static readonly isControlledField: string = "isControlled";
  public static readonly isFullScreenField: string = "isFullScreen";
  public static readonly fullScreenPermission: string = "fullscreen";
  public static readonly copyPermission: string = "clipboard-sanitized-write";
  public static readonly quietPermissions: readonly string[] = ["persistent-storage"];
  public static readonly localNetworkPermissions: readonly string[] = ["local-network", "loopback-network", "local-network-access"];
  public static readonly clipboardReadPermission: string = "clipboard-read";
  public static readonly mediaPermission: string = "media";
  public static readonly videoMedia: string = "video";
  public static readonly audioMedia: string = "audio";
  public static readonly enterHtmlFullScreenEvent: "enter-html-full-screen" = "enter-html-full-screen";
  public static readonly leaveHtmlFullScreenEvent: "leave-html-full-screen" = "leave-html-full-screen";
  public static readonly escapeKey: string = "Escape";
  public static readonly matchesField: string = "matches";
  public static readonly activeField: string = "active";
  public static readonly textField: string = "text";
  public static readonly matchCaseField: string = "matchCase";
  public static readonly chooseFolderChannel: string = "desktop:chooseFolder";
  public static readonly openDirectoryProperty: "openDirectory" = "openDirectory";
  public static readonly chooseFilePathChannel: string = "desktop:chooseFilePath";
  public static readonly extensionsField: "extensions" = "extensions";
  public static readonly folderField: "folder" = "folder";
  public static readonly maximumFileExtensions: number = 32;
  public static readonly fileExtensionPattern: RegExp = /^[A-Za-z0-9]{1,16}$/;
  public static readonly controlCharacterPattern: RegExp = /\p{Cc}/u;
  public static readonly filePathChoiceRefused: string =
    "A file chooser was not shown: a window part asked with options that are not 1 to 32 extensions of letters and digits and an absolute starting folder.";
  public static readonly folderChoiceRefused: string = "A folder chooser was not shown: a window part asked with options other than an absolute starting folder.";
  public static readonly saveFileChannel: string = "desktop:saveFile";
  public static readonly showOverwriteConfirmationProperty: "showOverwriteConfirmation" = "showOverwriteConfirmation";
  public static readonly plainFileNamePattern: RegExp =
    /^(?!(?:con|conin\$|conout\$|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$))[^\\/:*?"<>|\p{Cc}\p{Bidi_Control}]*[^\\/:*?"<>|\p{Cc}\p{Bidi_Control}. ]$/iu;
  public static readonly fileNameByteLimit: number = 255;
  public static readonly fileSaveByteLimit: number = 512 * 1024 * 1024;
  public static readonly fileSaveRefused: string =
    "A file was not saved: a window part asked with a name that is not a plain file name, or without bytes or with more than 512 MiB of them.";
  public static readonly fileSaveUntrusted: string = "A file was not saved: the request did not come from the window's own page.";
  public static readonly dialogAlreadyOpen: string = "A dialog was not shown: the window already shows a file or folder chooser or a save dialog for a window part.";
  public static readonly chooseFilesChannel: string = "desktop:chooseFiles";
  public static readonly grantFilesChannel: string = "desktop:grantFiles";
  public static readonly openFileProperty: "openFile" = "openFile";
  public static readonly multiSelectionsProperty: "multiSelections" = "multiSelections";
  public static readonly nameField: "name" = "name";
  public static readonly pathField: "path" = "path";
  public static readonly bytesField: "bytes" = "bytes";
  public static readonly sizeField: "size" = "size";
  public static readonly grantField: string = "grant";
  public static readonly mediaTypeField: string = "mediaType";
  public static readonly grantedField: string = "granted";
  public static readonly refusedField: string = "refused";
  public static readonly lifetimeField: "lifetime" = "lifetime";
  public static readonly multipleField: "multiple" = "multiple";
  public static readonly offeredFileLimit: number = 256;
  public static readonly pastedByteLimit: number = 64 * 1024 * 1024;
  public static readonly stagedByteLimit: number = 256 * 1024 * 1024;
  public static readonly unknownMediaType: string = "application/octet-stream";
  public static readonly pastedFileName: string = "pasted";
  public static readonly mediaTypePattern: RegExp = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,126}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,126}$/i;
  public static readonly fileGrantRefused: string =
    "No file was granted: a window part asked for a name that is not a module's, with options that are not a lifetime of up to 600 000 milliseconds, or with more than 256 files or files that are not files.";
  public static readonly fileGrantUntrusted: string = "No file was granted: the request did not come from the window's current page.";
  public static readonly sharedFileScheme: string = "desktop-file";
  public static readonly savedPageField: string = "savedPage";
  public static readonly savedIdentityField: string = "identity";
  public static readonly savedPageReadLimit: number = 10_000;
  public static readonly savedPageRunField: string = "savedPageRun";
  public static readonly savedPageOfferLimit: number = 30_000;
  public static readonly savedPageScheme: string = "local-page";
  public static readonly missingPageBody: string = "<!doctype html><title></title>";
  public static readonly missingPageType: string = "text/html; charset=utf-8";
  public static readonly closedPageFailure: string = "ERR_FILE_ACCESS_DENIED";
  public static readonly savedPageDisplayPattern: RegExp = /^file:\/\/\/(?![^#]*%(?:00|2f|5c))[^/?#\\]+\.(?:html?|xhtml)(?:#.*)?$/iu;
  public static readonly savedPageFailure: string = "ERR_FILE_NOT_FOUND";
  public static readonly savedPageFailureCode: number = -6;
  public static readonly savedPageTicket: string = "X-Desktop-Page-Request";
  public static readonly savedPageParts: readonly string[] = ["image", "stylesheet"];
  public static readonly savedPageFolderSuffix: string = "_files";
  public static readonly savedPageStyle: string = "stylesheet";
  public static readonly savedPageCss: string = "text/css";
  public static readonly savedPageHeaders: Readonly<Record<string, string>> = {
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "sandbox allow-popups allow-popups-to-escape-sandbox allow-downloads; script-src 'none'; font-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'"
  };
  public static readonly savedPageTypes: ReadonlyMap<string, string> = new Map([
    [".html", "text/html"], [".htm", "text/html"], [".xhtml", "application/xhtml+xml"]
  ]);
  public static readonly savedPartTypes: ReadonlyMap<string, string> = new Map([
    [".css", Resources.savedPageCss], [".png", "image/png"], [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"], [".gif", "image/gif"],
    [".webp", "image/webp"], [".avif", "image/avif"], [".ico", "image/x-icon"], [".svg", "image/svg+xml"], [".bmp", "image/bmp"]
  ]);
  public static readonly sharedFileRequestPattern: string = `${Resources.sharedFileScheme}://*/*`;
  public static readonly sharedFileHostPattern: RegExp = /^[0-9a-f]{32}$/;
  public static readonly sharedImageTypes: readonly string[] = ["image/png", "image/jpeg", "image/gif", "image/webp"];
  public static readonly contentTypeHeader: string = "Content-Type";
  public static readonly contentLengthHeader: string = "Content-Length";
  public static readonly getMethod: string = "GET";
  public static readonly postMethod: string = "POST";
  public static readonly reloadScript: string = "location.reload()";
  public static readonly notFoundStatus: number = 404;
  public static readonly sharedFileAddressRefused: string = "not a GET of a share's address";
  public static readonly sharedFileOriginRefused: string = "the request came from a page other than the window's";
  public static readonly sharedFileWindowRefused: string = "the request came from a window other than the share's";
  public static readonly sharedFileGrantUnreadable: string = "the runtime's answer was not a share";
  public static readonly sharedFilePageEnded: string = "its page ended";
  public static readonly sharedFileChanged: string = "the file changed or was replaced";
  public static readonly windowPageScheme: string = "desktop-window";
  public static readonly windowPageHost: string = "app";
  public static readonly windowPageOrigin: string = `${Resources.windowPageScheme}://${Resources.windowPageHost}`;
  public static readonly sharedFileHeaders: Readonly<Record<string, string>> = {
    "Access-Control-Allow-Origin": Resources.windowPageOrigin,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; sandbox"
  };
  public static readonly windowPageEscapePattern: RegExp = /%2f|%5c|%00|\\/i;
  public static readonly windowPageBadSegments: readonly string[] = ["", ".", ".."];
  public static readonly windowPageHeaders: Readonly<Record<string, string>> = {
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-cache"
  };
  public static readonly windowPageMediaTypes: Readonly<Record<string, string>> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".map": "application/json",
    ".txt": "text/plain; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".wasm": "application/wasm"
  };
  public static readonly windowPageNotGet: string = "the request is not a GET";
  public static readonly windowPageOtherHost: string = "it is on another host";
  public static readonly windowPageQuery: string = "its address has a query";
  public static readonly windowPageEscape: string = "its path has an encoded separator or NUL";
  public static readonly windowPageUndecoded: string = "its path has an escape that can't be decoded";
  public static readonly windowPageBadSegment: string = "its path has an empty, \".\" or \"..\" segment";
  public static readonly windowPageNoFolder: string = "the window app's folder can't be found";
  public static readonly windowPageNoFile: string = "the file can't be found";
  public static readonly windowPageOutside: string = "it leads out of the window app's folder";
  public static readonly windowPageUnread: string = "the file could not be read";
  public static readonly offeredFileNotRegular: string = "it is not a regular file.";
  public static readonly offeredFileLinkElsewhere: string = "a link in the path leads to a network or device path, which is never granted.";
  public static readonly offeredFileNotLocal: string = "the path isn't absolute; on Windows only a path on a drive, such as C:\\, is granted, never a network or device path.";
  public static readonly pastedFileTooLarge: string = "a paste may stage at most 64 MiB.";
  public static readonly stagedFolderFull: string = "the files staged for modules already hold 256 MiB.";
  public static readonly installCommandChannel: string = "desktop:installCommand";
  public static readonly readUpdateChannel: string = "desktop:readUpdate";
  public static readonly updateActionChannel: string = "desktop:updateAction";
  public static readonly browserLinksWaitingChannel: string = "desktop:browserLinksWaiting";
  public static readonly commandWaitingChannel: string = "desktop:commandWaiting";
  public static readonly fileDialogOpenedChannel: string = "desktop:fileDialogOpened";
  public static readonly quitQuestionChannel: string = "desktop:quitQuestion";
  public static readonly updateFailureChannel: string = "desktop:updateFailure";
  public static readonly readTrayAvailableChannel: string = "desktop:readTrayAvailable";
  public static readonly trayAvailableChannel: string = "desktop:trayAvailable";
  public static readonly readNotificationsBlockedChannel: string = "desktop:readNotificationsBlocked";
  public static readonly notificationsBlockedChannel: string = "desktop:notificationsBlocked";
  public static readonly openNotificationSettingsChannel: string = "desktop:openNotificationSettings";
  public static readonly readFullScreenChannel: string = "desktop:readFullScreen";
  public static readonly fullScreenChannel: string = "desktop:fullScreen";
  public static readonly readMaximizedChannel: string = "desktop:readMaximized";
  public static readonly maximizedChannel: string = "desktop:maximized";
  public static readonly readInFrontChannel: string = "desktop:readInFront";
  public static readonly inFrontChannel: string = "desktop:inFront";
  public static readonly windowActionChannel: string = "desktop:windowAction";
  public static readonly browserDefaultsChannel: string = "desktop:browserDefaults";
  public static readonly chooseBrowserFileChannel: string = "desktop:chooseBrowserFile";
  public static readonly takeBrowserLinksChannel: string = "desktop:takeBrowserLinks";
  public static readonly readOtherWindowsChannel: string = "desktop:readOtherWindows";
  public static readonly otherWindowsChannel: string = "desktop:otherWindows";
  public static readonly moveWindowChannel: string = "desktop:moveWindow";
  public static readonly dragTabsChannel: string = "desktop:dragTabs";
  public static readonly moveTabsChannel: string = "desktop:moveTabs";
  public static readonly tabsOverChannel: string = "desktop:tabsOver";
  public static readonly tabsArrivedChannel: string = "desktop:tabsArrived";
  public static readonly tabsArrivedClaimChannel: string = "desktop:tabsArrivedClaim";
  public static readonly tabsArrivedAnswerChannel: string = "desktop:tabsArrivedAnswer";
  public static readonly lossesField: string = "losses";
  public static readonly isSetField: string = "isSet";
  public static readonly movedCopiesLeft: string = "The tabs stayed in their window, but copies of their pages' sessions for the other window could not be removed.";
  public static readonly webViewCopyWithoutPage: string = "The tabs stayed in their window, since the copy of a page's session didn't hold the page.";
  public static readonly webViewCopyNotSaved: string = "The tabs stayed in their window, since the newest session of a page isn't on the disk.";
  public static readonly tabsNotMovedForChange: string = "The tabs stayed in their window, since its page or one of their web views changed meanwhile.";
  public static readonly tabsNotMovedForClear: string = "The tabs stayed in their window, since kept history was removed meanwhile.";
  public static readonly tabMoveAnswerLimit: number = 5000;
  public static readonly tabsField: string = "tabs";
  public static readonly instanceField: string = "instance";
  public static readonly tabSetField: string = "set";
  public static readonly isNewWindowField: string = "isNewWindow";
  public static readonly layoutField: string = "layout";
  public static readonly restField: string = "rest";
  public static readonly pointField: string = "point";
  public static readonly tabWindowOffsetX: number = 120;
  public static readonly tabWindowOffsetY: number = 20;
  public static readonly takeCommandChannel: string = "desktop:takeCommand";
  public static readonly takeOpenPathChannel: string = "desktop:takeOpenPath";
  public static readonly quitAnswerChannel: string = "desktop:quitAnswer";
  public static readonly holdInputChannel: string = "desktop:holdInput";
  public static readonly quitShownChannel: string = "desktop:quitShown";
  public static readonly moduleLogChannel: string = "desktop:moduleLog";
  public static readonly windowErrorChannel: string = "desktop:windowError";
  public static readonly copyTextLimit: number = 32 * 1024 * 1024;
  public static readonly copyImageChannel: string = "desktop:copyImage";
  public static readonly imageCopyByteLimit: number = 64 * 1024 * 1024;
  public static readonly imageCopyPixelLimit: number = 50_000_000;
  public static readonly imageCopySideLimit: number = 16384;
  public static readonly pngSignature: readonly number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52];
  public static readonly pngHeaderLength: number = 33;
  public static readonly imageCopyRefused: string =
    "An image was not copied: a window part asked without the bytes of a PNG image of at most 16384 pixels a side and 50 million in all, or with more than 64 MiB of them.";
  public static readonly imageCopyUndecoded: string = "An image was not copied: its PNG bytes did not decode.";
  public static readonly imageCopyBusy: string = "An image was not copied: the window was still copying another image.";
  public static readonly textCopyUntrusted: string = "A text was not copied: the request did not come from the window's own page.";
  public static readonly textCopyRefused: string = "A text was not copied: it was not text, or longer than 33554432 UTF-16 code units.";
  public static readonly imageCopyUntrusted: string = "An image was not copied: the request did not come from the window's own page.";
  public static readonly webViewAddressLimit: number = 32768;
  public static readonly webViewSchemes: readonly string[] = ["http:", "https:"];
  public static readonly fileProtocol: string = "file:";
  public static readonly webPageExtensions: readonly string[] = [".html", ".htm", ".xhtml"];
  public static readonly dataScheme: string = "data:";
  public static readonly webViewSubresourceSchemes: readonly string[] = [Resources.dataScheme, "blob:"];
  public static readonly loginMark: string = "@";
  public static readonly heldLoginPattern: RegExp = /(?:https?|wss?):\/\/[^\s\/?#"<>]*@/i;
  public static readonly loginInText: RegExp = /(?<=(?:https?|wss?):\/\/)[^\s\/?#"<>]*@/gi;
  public static readonly loginHeaderValue: RegExp = /^\s*(?:basic|digest|ntlm|negotiate)(?:\s|$)/i;
  public static readonly loginHeaderLine: RegExp = /^authorization:[ \t]*(?:basic|digest|ntlm|negotiate)(?:[ \t][^\r\n]*)?(?:\r?\n|$)/gim;
  public static readonly debuggerMember: string = "debugger";
  public static readonly returnedHeaderFields: readonly string[] = ["requestHeaders", "responseHeaders"];
  public static readonly wholeEngineMembers: readonly string[] = ["setWindowOpenHandler", "onBeforeRequest", "serveSavedPages", "executeJavaScript", "executeJavaScriptInIsolatedWorld", "executeJavaScriptInMainFrame", "executeJavaScriptInFrame", "executeJavaScriptInNamedWorld"];
  public static readonly webViewSocketSchemes: ReadonlyMap<string, string> = new Map([["ws:", "http:"], ["wss:", "https:"]]);
  public static readonly webViewLoopbackName: string = "localhost";
  public static readonly webViewLoopbackSuffix: string = ".localhost";
  public static readonly webViewLocalNameSuffixes: readonly string[] = [".local", ".home.arpa", ".internal", ".lan", ".home", ".localdomain"];
  public static readonly webViewHostSeparator: string = ".";
  public static readonly ipv6LinkLocalPattern: RegExp = /^fe[89ab]/u;
  public static readonly webViewSubnetHextets: number = 4;
  public static readonly webViewWildcard: string = "*";
  public static readonly webViewWildcardPrefix: string = "*.";
  public static readonly webViewOriginSeparator: string = "//";
  public static readonly webViewHextets: number = 8;
  public static readonly webViewDefaultPorts: ReadonlyMap<string, number> = new Map([["http:", 80], ["https:", 443], ["ws:", 80], ["wss:", 443]]);
  public static readonly webViewBracketsPattern: RegExp = /^\[|\]$/gu;
  public static readonly directProxy: string = "DIRECT";
  public static readonly freshLookup = "disallowed" as const;
  public static readonly webViewTrailingDotPattern: RegExp = /\.$/u;
  public static readonly webViewZoneSeparator: string = "%";
  public static readonly blankPage: string = "about:blank";
  public static readonly processStartPage: string = "http://start.invalid/";
  public static readonly webViewMarker: string = "noldovaView=view:";
  public static readonly sourceDocument: string = "about:srcdoc";
  public static readonly sourceDocumentPath: string = "srcdoc";
  public static readonly aboutScheme: string = "about:";
  public static readonly openedAppLinkSchemes: readonly string[] = ["mailto:", "tel:"];
  public static readonly refusedAppLinkSchemes: readonly string[] = [
    "http", "https", "ws", "wss", "ftp", "about", "blob", "data", "filesystem", "javascript", "view-source", "devtools",
    Resources.sharedFileScheme, Resources.savedPageScheme, Resources.windowPageScheme,
    "file", "afp", "cifs", "nfs", "smb", "disk", "disks", "shell", "search", "search-ms", "res", "mk", "its", "ms-its", "jar",
    "applescript", "vbscript", "x-man-page", "help", "hcp", "ms-help", "ms-msdt", "ms-officecmd", "ms-appinstaller", "ie.http", "nntp", "vnd.ms.radio"
  ];
  public static readonly addressSchemeEnd: string = "://";
  public static readonly desktopEntrySuffix: string = ".desktop";
  public static readonly appLinkNameLimit: number = 256;
  public static readonly openExternalPermission: string = "openExternal";
  public static readonly appMissingRequest: string = "appMissing";
  public static readonly schemeField: string = "scheme";
  public static readonly appField: string = "app";
  public static readonly refusedAppLinkPrefixes: readonly string[] = ["chrome", "local+", "ms-cxh", "ms-settings", "x-apple.systempreferences"];
  public static readonly webViewPartitionPrefix: string = "persist:";
  public static readonly webViewPartitionSeparator: string = ".";
  public static readonly webViewsPerPane: number = 32;
  public static readonly webViewBacklogLimit: number = 256;
  public static readonly webViewReplyLimit: number = 4 * 1024 * 1024;
  public static readonly webViewEventLimit: number = 64 * 1024;
  public static readonly webViewProtocolVersion: string = "1.3";
  public static readonly webViewServerErrorCode: number = -32000;
  public static readonly webViewAbortedLoadCode: number = -3;
  public static readonly webViewRtcPolicy: "disable_non_proxied_udp" = "disable_non_proxied_udp";
  public static readonly pageEnableMethod: string = "Page.enable";
  public static readonly fetchEnableMethod: string = "Fetch.enable";
  public static readonly fetchDisableMethod: string = "Fetch.disable";
  public static readonly requestPausedEvent: string = "Fetch.requestPaused";
  public static readonly continueRequestMethod: string = "Fetch.continueRequest";
  public static readonly fulfillRequestMethod: string = "Fetch.fulfillRequest";
  public static readonly networkIdField: string = "networkId";
  public static readonly requestIdField: string = "requestId";
  public static readonly documentRequests: object = { patterns: [{ urlPattern: "*", resourceType: "Document", requestStage: "Request" }] };
  public static readonly pageReplacementTimeout: number = 1_000;
  public static readonly enableCommand: string = "enable";
  public static readonly disableCommand: string = "disable";
  public static readonly getFrameTreeMethod: string = "Page.getFrameTree";
  public static readonly createIsolatedWorldMethod: string = "Page.createIsolatedWorld";
  public static readonly evaluateMethod: string = "Runtime.evaluate";
  public static readonly childFramesField: string = "childFrames";
  public static readonly executionContextIdField: string = "executionContextId";
  public static readonly contextIdField: string = "contextId";
  public static readonly expressionField: string = "expression";
  public static readonly silentField: string = "silent";
  public static readonly targetInfoField: string = "targetInfo";
  public static readonly waitingForDebuggerField: string = "waitingForDebugger";
  public static readonly awaitPromiseField: string = "awaitPromise";
  public static readonly returnByValueField: string = "returnByValue";
  public static readonly resultField: string = "result";
  public static readonly valueField: string = "value";
  public static readonly takeAccessKeyExpression: string = "globalThis.noldovaTakeAccessKey?.() ?? null";
  public static readonly frameAttachedEvent: string = "Page.frameAttached";
  public static readonly frameDetachedEvent: string = "Page.frameDetached";
  public static readonly removeReason: string = "remove";
  public static readonly frameNavigatedEvent: string = "Page.frameNavigated";
  public static readonly formSubmissionPost: string = "formSubmissionPost";
  public static readonly currentTabDisposition: string = "currentTab";
  public static readonly navigationRequestEvent: string = "Page.frameRequestedNavigation";
  public static readonly loadStartEvent: string = "Page.frameStartedNavigating";
  public static readonly reloadNavigationTypes: readonly string[] = ["reload", "reloadBypassingCache"];
  public static readonly navigationStartEvents: readonly string[] = [Resources.navigationRequestEvent, Resources.loadStartEvent];
  public static readonly interceptFileChooserMethod: string = "Page.setInterceptFileChooserDialog";
  public static readonly addScriptMethod: string = "Page.addScriptToEvaluateOnNewDocument";
  public static readonly sourceField: string = "source";
  public static readonly worldNameField: string = "worldName";
  public static readonly runImmediatelyField: string = "runImmediately";
  public static readonly absentInPageScript: string = "delete globalThis.WebTransport; delete Navigator.prototype.serviceWorker; "
    + "delete globalThis.ServiceWorkerRegistration?.prototype.backgroundFetch; delete globalThis.BackgroundFetchManager; "
    + "delete globalThis.ServiceWorker; delete globalThis.ServiceWorkerContainer; delete globalThis.ServiceWorkerRegistration; "
    + "delete Navigator.prototype.setAppBadge; delete Navigator.prototype.clearAppBadge;";
  public static readonly absentInWorkerScript: string = "Object.defineProperty(globalThis, \"WebTransport\", { value: undefined, writable: false, enumerable: false, configurable: false });";
  public static readonly accessKeyWorld: string = "noldova.accessKeys";
  public static readonly historyField: string = "history";
  public static readonly actionField: string = "action";
  public static readonly historyWorld: string = "noldova.history";
  public static readonly historyBinding: string = "noldovaNoteHistory";
  public static readonly historyPressLimit: number = 1000;
  public static readonly historyPressMemory: number = 2000;
  public static readonly swipeDistance: number = 200;
  public static readonly swipeDrift: number = 20;
  public static readonly swipePauseTime: number = 150;
  public static readonly swipeEndTime: number = 100;
  public static readonly swipeBeginTime: number = 50;
  public static readonly swipeLiftTime: number = 30;
  public static readonly swipeStepTime: number = 1000;
  public static readonly scrollPhaseAddonFile: string = "scroll-phase.node";
  public static readonly watchScrollsFunction: "watchScrolls" = "watchScrolls";
  public static readonly closeScrollWatchFunction: "closeWatch" = "closeWatch";
  public static readonly notificationStatusAddonFile: string = "notification-status.node";
  public static readonly readNotificationStatusFunction: "readStatus" = "readStatus";
  public static readonly notificationsDeniedStatus: number = 1;
  public static readonly notificationsAllowedStatus: number = 2;
  public static readonly scrollBeganBit: number = 1;
  public static readonly scrollEndedBit: number = 8;
  public static readonly scrollCancelledBit: number = 16;
  public static readonly scrollMomentumFactor: number = 256;
  public static readonly sidewaysField: string = "sideways";
  public static readonly downField: string = "down";
  public static readonly isFreeField: string = "isFree";
  public static readonly gestureScrollBeginType: string = "gestureScrollBegin";
  public static readonly gestureScrollEndType: string = "gestureScrollEnd";
  public static readonly swipeSetting: string = "AppleEnableSwipeNavigateWithScrolls";
  public static readonly swipeSettingOff: readonly string[] = ["0", "NO", "false"];
  public static readonly isInnerField: string = "isInner";
  public static readonly wheelZoomDistance: number = 100;
  public static readonly wheelZoomEndTime: number = 150;
  public static readonly wheelNotchPause: number = 55;
  public static readonly wheelFrameTime: number = 17;
  public static readonly wheelNotchRise: number = 3;
  public static readonly wheelNotchGrowth: number = 1.5;
  public static readonly wheelNotchSize: number = 120;
  public static readonly wheelNotchDrift: number = 0.05;
  public static readonly mouseWheelType: string = "mouseWheel";
  public static readonly metaKeyName: string = "Meta";
  public static readonly notchesField: string = "notches";
  public static readonly ratioField: string = "ratio";
  public static readonly timeField: string = "time";
  public static readonly heardField: string = "heard";
  public static readonly isNewField: string = "isNew";
  public static readonly wheelWorld: string = "noldova.wheel";
  public static readonly wheelBinding: string = "noldovaNoteWheel";
  public static readonly wheelScript: string = `globalThis.noldovaHoldWheel ??= (() => {
  let isHeld = false;
  let isHeard = false;
  let isOver = true;
  let isNew = true;
  let timer;
  let frame;
  const hear = event => {
    if (!event.isTrusted || !event.cancelable || event.defaultPrevented || event.ctrlKey || isOver && (!event.metaKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)))
      return;
    event.preventDefault();
    isOver = false;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    timer = setTimeout(() => { frame = requestAnimationFrame(end); }, ${Resources.wheelZoomEndTime});
    if (!event.metaKey || event.deltaY === 0)
      return;
    globalThis.noldovaNoteWheel?.(JSON.stringify({ down: event.deltaY, notches: event.wheelDeltaY / ${Resources.wheelNotchSize}, ratio: devicePixelRatio, time: event.timeStamp, heard: performance.now(), isNew }));
    isNew = false;
  };
  const leave = () => {
    if (isHeld || !isHeard || !isOver)
      return;
    isHeard = false;
    removeEventListener("wheel", hear);
  };
  const end = () => {
    isOver = true;
    isNew = true;
    leave();
  };
  return held => {
    isHeld = held;
    if (held && !isHeard) {
      isHeard = true;
      addEventListener("wheel", hear, { passive: false });
    }
    leave();
  };
})();`;
  public static readonly magnifyMaximum: number = 4;
  public static readonly magnifyDistance: number = 100;
  public static readonly magnifyEndTime: number = 200;
  public static readonly pageScaleMethod: string = "Emulation.setPageScaleFactor";
  public static readonly pageScaleField: string = "pageScaleFactor";
  public static readonly turnField: string = "turn";
  public static readonly scaleField: string = "scale";
  public static readonly shownField: string = "shown";
  public static readonly magnifyScript: string = `(() => {
  const { visualViewport: view } = globalThis;
  let last = -Infinity;
  let isNew = false;
  let grip = null;
  let shown = 1;
  const tellShown = () => {
    if (view.scale === shown)
      return;
    shown = view.scale;
    globalThis.noldovaNoteHistory?.(JSON.stringify({ shown }));
  };
  if (parent === self) {
    view.addEventListener("resize", tellShown);
    addEventListener("pageshow", tellShown);
    requestAnimationFrame(tellShown);
  }
  const findScale = () => {
    try {
      return top.visualViewport.scale;
    }
    catch {
      return undefined;
    }
  };
  globalThis.noldovaFindPlace = (frame, x, y) => {
    const { left, top, width, height } = frame.getBoundingClientRect();
    const { paddingLeft, paddingTop } = getComputedStyle(frame);
    return {
      x: left + (frame.clientLeft + parseFloat(paddingLeft) + x) * width / frame.offsetWidth,
      y: top + (frame.clientTop + parseFloat(paddingTop) + y) * height / frame.offsetHeight
    };
  };
  globalThis.noldovaHoldView = (x, y) => {
    grip = { x: x + scrollX, y: y + scrollY, left: (x - view.offsetLeft) * view.scale, top: (y - view.offsetTop) * view.scale };
  };
  globalThis.noldovaPlaceView = scale => {
    const { documentElement: root } = document;
    if (root === null)
      return;
    const { left, top } = root.getBoundingClientRect();
    const { direction, writingMode } = getComputedStyle(root);
    const place = {
      scrollMargin: \`\${top + scrollY - grip.y + grip.top / scale}px 0px 0px \${left + scrollX - grip.x + grip.left / scale}px\`, scrollPadding: "0px", scrollSnapType: "none"
    };
    const placed = root.animate([place, place], 1000);
    placed.pause();
    root.scrollIntoView({ block: writingMode.endsWith("-rl") ? "end" : "start", inline: direction === "rtl" ? "end" : "start", behavior: "instant" });
    placed.cancel();
  };
  addEventListener("wheel", event => {
    if (!event.isTrusted || !event.ctrlKey)
      return;
    isNew ||= event.timeStamp - last > ${Resources.magnifyEndTime};
    last = event.timeStamp;
    const scale = findScale();
    setTimeout(() => {
      if (event.defaultPrevented)
        return;
      globalThis.noldovaNoteHistory?.(JSON.stringify({ turn: event.deltaY, scale, x: event.clientX, y: event.clientY, isNew, isInner: parent !== self }));
      isNew = false;
    });
  }, { capture: true, passive: true });
})();`;
  public static readonly getFrameOwnerMethod: string = "DOM.getFrameOwner";
  public static readonly isTakenField: string = "isTaken";
  public static readonly historyButtons: ReadonlyMap<string, WebViewAction> = new Map([["back", WebViewAction.Back], ["forward", WebViewAction.Forward]]);
  public static readonly historyCommands: ReadonlyMap<string, WebViewAction> = new Map([["browser-backward", WebViewAction.Back], ["browser-forward", WebViewAction.Forward]]);
  public static readonly historySwipes: ReadonlyMap<string, WebViewAction> = new Map([["left", WebViewAction.Back], ["right", WebViewAction.Forward]]);
  public static readonly appCommandEvent: "app-command" = "app-command";
  public static readonly swipeEvent: "swipe" = "swipe";
  public static readonly historyScript: string = `(() => {
  const tell = (press, event) => setTimeout(() => {
    if (performance.now() - event.timeStamp < ${Resources.historyPressLimit})
      globalThis.noldovaNoteHistory?.(JSON.stringify({ press, isTaken: event.defaultPrevented }));
  });
  addEventListener("keydown", event => {
    if (event.isTrusted && !event.repeat && event.altKey !== event.metaKey && !event.ctrlKey && !event.shiftKey)
      tell(\`\${event.altKey ? "Alt" : "Meta"}+\${event.code}\`, event);
  }, true);
  addEventListener("mouseup", event => {
    if (event.isTrusted && event.button > 2)
      tell(event.button === 3 ? "back" : "forward", event);
  }, true);
})();`;
  public static readonly accessKeyCodePattern: RegExp = /^(?:Key[A-Z]|Digit[0-9])$/;
  public static readonly accessKeyScript: string = `(() => {
  let decided = null;
  let waiting = null;
  addEventListener("keydown", event => {
    if (!event.isTrusted)
      return;
    decided = null;
    if (!event.altKey || event.ctrlKey || event.shiftKey || event.metaKey || event.repeat || event.isComposing || !/^(?:Key[A-Z]|Digit[0-9])$/.test(event.code))
      return;
    const decision = new Promise(resolve => setTimeout(() => resolve(event.defaultPrevented ? null : JSON.stringify({ key: event.key, code: event.code }))));
    if (waiting === null)
      decided = decision;
    else {
      waiting(decision);
      waiting = null;
    }
  });
  globalThis.noldovaTakeAccessKey = () => {
    if (waiting !== null) {
      waiting(null);
      waiting = null;
    }
    const taken = decided ?? new Promise(resolve => {
      waiting = resolve;
      setTimeout(() => {
        if (waiting === resolve) {
          waiting = null;
          resolve(null);
        }
      }, 500);
    });
    decided = null;
    return taken;
  };
})();`;
  public static readonly fileChooserOpenedEvent: string = "Page.fileChooserOpened";
  public static readonly dispatchKeyEventMethod: string = "Input.dispatchKeyEvent";
  public static readonly dispatchTouchEventMethod: string = "Input.dispatchTouchEvent";
  public static readonly inputDomainPrefix: string = "Input.";
  public static readonly beforeInputEvent: "before-input-event" = "before-input-event";
  public static readonly beforeMouseEvent: "before-mouse-event" = "before-mouse-event";
  public static readonly keyDownInputs: readonly string[] = ["keyDown", "rawKeyDown"];
  public static readonly codeField: string = "code";
  public static readonly modifiersField: string = "modifiers";
  public static readonly originField: string = "origin";
  public static readonly isPopUpField: string = "isPopUp";
  public static readonly originsField: string = "origins";
  public static readonly networkSitesField: string = "networkSites";
  public static readonly kindsField: string = "kinds";
  public static readonly dispositionField: string = "disposition";
  public static readonly refusedPageLimit: number = 64;
  public static readonly refusedPageNameLimit: number = 64;
  public static readonly refusedPageOriginLimit: number = 256;
  public static readonly refusedPagePrefix: string = "data:text/html;base64,";
  public static readonly refusedPageBackground: string = "Canvas";
  public static readonly refusedPageText: string = "CanvasText";
  public static readonly namelessRefusedReason: string = "Its address isn't one this view opens.";
  public static readonly hiddenRefusedTarget: string = "this address";
  public static readonly altModifier: number = 1;
  public static readonly ctrlModifier: number = 2;
  public static readonly metaModifier: number = 4;
  public static readonly shiftModifier: number = 8;
  public static readonly insertTextMethod: string = "Input.insertText";
  public static readonly focusEmulationMethod: string = "Emulation.setFocusEmulationEnabled";
  public static readonly enabledParameter: string = "enabled";
  public static readonly focusBarrierScript: string = "0";
  public static readonly pressOrderScript: string = "new Promise(resolve => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); resolve([...document.querySelectorAll(\"webview\")]"
    + ".flatMap(t => { const box = t.getBoundingClientRect(); try { return [{ id: t.getWebContentsId(), x: box.left, y: box.top }]; } catch { return []; } })); }; port2.postMessage(0); })";
  public static readonly layoutMetricsMethod: string = "Page.getLayoutMetrics";
  public static readonly layoutViewportField: string = "cssLayoutViewport";
  public static readonly pageXField: string = "pageX";
  public static readonly pageYField: string = "pageY";
  public static readonly clientWidthField: string = "clientWidth";
  public static readonly clientHeightField: string = "clientHeight";
  public static readonly scrollBackWorld: number = 1998;
  public static readonly sizeWaitScript: string = "new Promise(resolve => { const settle = () => { if (innerWidth === 0 || innerHeight === 0) return; "
    + "removeEventListener('resize', settle, true); resolve(); }; addEventListener('resize', settle, true); settle(); })";
  public static readonly anchorField: string = "anchor";
  public static readonly anchorTagField: string = "tag";
  public static readonly anchorTopField: string = "top";
  public static readonly anchorFunctions: string = "const childrenOf = Function.prototype.call.bind(Object.getOwnPropertyDescriptor(Element.prototype, 'children').get); "
    + "const holds = t => [...t.childNodes].some(u => u.nodeType === Node.TEXT_NODE && /[^\\p{N}\\s]/u.test(u.data)); "
    + "const check = t => { let sum = 5381; for (const u of t.textContent.trim().slice(0, 1000).replace(/\\p{N}+/gu, '').slice(0, 500)) sum = Math.imul(sum, 33) ^ u.codePointAt(0); return sum >>> 0; }; ";
  public static readonly anchorFindScript: string = `(() => { ${Resources.anchorFunctions}`
    + "const kinds = new Map(); const countKinds = tag => { const sums = new Map(); for (const t of document.getElementsByTagName(tag)) if (holds(t)) sums.set(check(t), (sums.get(check(t)) ?? 0) + 1); kinds.set(tag, sums); return sums; }; "
    + "const isAlone = t => (kinds.get(t.localName) ?? countKinds(t.localName)).get(check(t)) === 1; "
    + "const isPassedOver = t => { const { position, overflowY } = getComputedStyle(t); return t.isContentEditable || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'SELECT'].includes(t.tagName) "
    + "|| ['fixed', 'sticky'].includes(position) || t !== document.body && (t.scrollTop !== 0 || t.scrollHeight > t.clientHeight && ['auto', 'scroll'].includes(overflowY)); }; "
    + "const find = t => { const box = t.getBoundingClientRect(); const bottom = box.top + Math.max(box.height, t.scrollHeight); "
    + "if (box.height > 0 && (bottom <= 0 || box.top >= innerHeight) || isPassedOver(t)) return null; for (const u of childrenOf(t)) { const found = find(u); if (found !== null) return found; } "
    + "return box.height > 0 && box.bottom > 0 && box.top < innerHeight && holds(t) && isAlone(t) ? t : null; }; "
    + "const found = scrollY === 0 || document.body === null ? null : find(document.body); "
    + "return found === null ? null : { tag: found.localName, check: check(found), top: found.getBoundingClientRect().top }; })()";
  public static readonly fullScreenWorld: number = 1996;
  public static readonly paintedWorld: number = 1995;
  public static readonly paintedScript: string = "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))";
  public static readonly fullScreenEntryTimeout: number = 1000;
  public static readonly fullScreenEntryScript: string = "new Promise(resolve => { const look = () => { if (document.fullscreenElement === null) return; "
    + "removeEventListener('fullscreenchange', look, true); removeEventListener('resize', look, true); resolve(true); }; "
    + "addEventListener('fullscreenchange', look, true); addEventListener('resize', look, true); look(); })";
  public static readonly isDownField: string = "isDown";
  public static readonly blurEvent: "blur" = "blur";
  public static readonly permissionWorld: string = "noldova.permissions";
  public static readonly pageFocusScript: string = "new Promise(resolve => { if (document.hasFocus()) { resolve(true); return; } "
    + "addEventListener('focus', () => resolve(true), { once: true }); setTimeout(() => resolve(false), 1000); })";
  public static readonly editableFocusScript: string = "(() => { const element = document.activeElement; "
    + "if (element === null || !document.hasFocus()) return false; if (element.isContentEditable || element instanceof HTMLTextAreaElement "
    + "|| element instanceof HTMLSelectElement) return true; return element instanceof HTMLInputElement && !['button', 'checkbox', 'color', 'file', "
    + "'hidden', 'image', 'radio', 'range', 'reset', 'submit'].includes(element.type); })()";
  public static readonly menuFocusTimeout: number = 1000;
  public static readonly webViewScrollReadTimeout: number = 500;
  public static readonly webViewFocusEndTimeout: number = 250;
  public static readonly webViewSessionKeyPattern: RegExp = /^[A-Za-z0-9_-]{1,64}$/;
  public static readonly webViewSessionsFolder: string = "noldova-web-view-sessions";
  public static readonly webViewPermissionsFile: string = "noldova-web-view-permissions.json";
  public static readonly webViewSoundSitesFile: string = "noldova-web-view-sound-sites.json";
  public static readonly webViewSoundSiteLimit: number = 1_000;
  public static readonly webViewSoundLearningTime: number = 7_000;
  public static readonly webViewSoundPauseTime: number = 2000;
  public static readonly isPlayingField: string = "isPlaying";
  public static readonly isMutedField: string = "isMuted";
  public static readonly sitesField: string = "sites";
  public static readonly profileKeyPattern: RegExp = /^[a-z0-9][a-z0-9-]{0,63}$/;
  public static readonly webViewSessionExtension: string = ".session";
  public static readonly webViewSessionSeparator: string = "-";
  public static readonly webViewSessionDigest: string = "sha256";
  public static readonly webViewSessionDigestLength: number = 32;
  public static readonly webViewSessionEntryLimit: number = 50;
  public static readonly webViewSessionByteLimit: number = 1024 * 1024;
  public static readonly webViewSessionLimit: number = 200;
  public static readonly webViewSessionSaveInterval: number = 2000;
  public static readonly webViewClosedSessionLimit: number = 25;
  public static readonly webViewClosedSessionByteLimit: number = 8 * 1024 * 1024;
  public static readonly webViewSessionVersion: number = 1;
  public static readonly webViewFormTimeout: number = 1000;
  public static readonly webViewFormNoteTime: number = 1100;
  public static readonly webViewHiddenFormNoteTime: number = 5100;
  public static readonly webViewFormSettleTimeout: number = 7000;
  public static readonly webViewSessionsFolderRemoval: RmOptions = { recursive: true, force: true, maxRetries: 10, retryDelay: 50 };
  public static readonly sessionDataPath: "sessionData" = "sessionData";
  public static readonly temporaryPath: "temp" = "temp";
  public static readonly partitionsFolder: string = "Partitions";
  public static readonly markField: string = "mark";
  public static readonly networkFolder: string = "Network";
  public static readonly cookiesFile: string = "Cookies";
  public static readonly existingDatabaseSearch: string = "?mode=rw";
  public static readonly cookieMarksQuery: string = "SELECT DISTINCT CAST(substr(encrypted_value, 1, 3) AS TEXT) AS mark FROM cookies WHERE is_persistent = 1 AND length(encrypted_value) > 0";
  public static readonly entriesField: string = "entries";
  public static readonly hostsField: string = "hosts";
  public static readonly addressesField: string = "addresses";
  public static readonly indexField: string = "index";
  public static readonly scrollField: string = "scroll";
  public static readonly pageStateField: string = "pageState";
  public static readonly webViewSessionsUnprotected: string =
    "This system protects no secrets, so no web view's session is kept for the next start.";
  public static readonly webViewSessionsLocked: string = "The system's secret storage opens none of the kept sessions now.";
  public static readonly keyringAnswerLimit: number = 5_000;
  public static readonly webViewScrollUnread: string = "its restored page did not answer where it was scrolled";
  public static readonly webViewScrollUnbound: string = "its page was replaced or closed while it loaded";
  public static readonly webViewScrollNavigated: string = "a navigation came while its page loaded";
  public static readonly webViewScrollInput: string = "an input came while its page loaded";
  public static readonly webViewScrollRedirected: string = "its page went to another address while it loaded";
  public static readonly pointerMoveTypes: readonly string[] = ["mouseMove", "mouseEnter", "mouseLeave"];
  public static readonly autoRepeatField: string = "autoRepeat";
  public static readonly keyDownType: "keyDown" = "keyDown";
  public static readonly rawKeyDownType: string = "rawKeyDown";
  public static readonly charType: string = "char";
  public static readonly silentKey: JsonObject = { type: Resources.charType, isSystemKey: true };
  public static readonly keyUpType: string = "keyUp";
  public static readonly keyModifiers: readonly WebViewKeyModifier[] = [
    new WebViewKeyModifier(Resources.altModifier, "alt"), new WebViewKeyModifier(Resources.ctrlModifier, "control"),
    new WebViewKeyModifier(Resources.metaModifier, "meta"), new WebViewKeyModifier(Resources.shiftModifier, "shift")
  ];
  public static readonly autoRepeatModifier: NonNullable<KeyboardInputEvent["modifiers"]>[number] = "isautorepeat";
  public static readonly pressField: string = "press";
  public static readonly isPairPressField: string = "isPairPress";
  public static readonly isInPopUpField: string = "isInPopUp";
  public static readonly webViewKeyTexts: ReadonlyMap<string, string> = new Map([["Enter", "\r"]]);
  public static readonly webViewKeyNames: ReadonlyMap<string, string> = new Map([["ArrowUp", "Up"], ["ArrowDown", "Down"], ["ArrowLeft", "Left"], ["ArrowRight", "Right"], [" ", "Space"], ["+", "Plus"]]);
  public static readonly clipboardKeys: ReadonlyMap<string, readonly NonNullable<KeyboardInputEvent["modifiers"]>[number][]> = new Map([
    ["c", ["control", "meta"]], ["x", ["control", "meta"]], ["v", ["control", "meta"]], ["insert", ["control", "meta", "shift"]], ["delete", ["shift"]], ["\u007f", ["shift"]], ["copy", []], ["cut", []], ["paste", []]
  ]);
  public static readonly clipboardKeyNumbers: ReadonlyMap<number, number> = new Map([
    [67, Resources.ctrlModifier | Resources.metaModifier], [88, Resources.ctrlModifier | Resources.metaModifier], [86, Resources.ctrlModifier | Resources.metaModifier],
    [45, Resources.ctrlModifier | Resources.metaModifier | Resources.shiftModifier], [46, Resources.shiftModifier]
  ]);
  public static readonly webViewTextUnreadable: string = "The text input names no text.";
  public static readonly webViewKeyUnreadable: string = "The key event names no key, or a type the page's input doesn't take.";
  public static readonly webViewKeyNumberUnreadable: string = "The key event's windowsVirtualKeyCode is no whole number from 0 to 255.";
  public static readonly webViewInputPageGone: string = "The page changed before it took the input.";
  public static readonly webViewInputUnanswered: string = "The page changed before it answered; the input may have been taken.";
  public static readonly keyNumberLimit: number = 255;
  public static readonly mainFrameResource: string = "mainFrame";
  public static readonly subFrameResource: string = "subFrame";
  public static readonly objectResource: string = "object";
  public static readonly documentResources: readonly string[] = [Resources.mainFrameResource, Resources.subFrameResource, Resources.objectResource];
  public static readonly pdfTypePattern: RegExp = /^\s*application\/pdf\s*(?:;[^,]*)?$/iu;
  public static readonly pdfDocumentLimit: number = 64;
  public static readonly pdfViewerOrigin: string = "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai";
  public static readonly unsavedPdfName: string = "noldovaIsUnsaved";
  public static readonly unsavedPdfExpression: string = `globalThis.${Resources.unsavedPdfName}?.()`;
  public static readonly pdfViewerAddress: string = `${Resources.pdfViewerOrigin}/`;
  public static readonly pdfViewerPage: string = `${Resources.pdfViewerAddress}index.html`;
  public static readonly pdfViewerAddresses: readonly string[] = [Resources.pdfViewerAddress, "chrome://resources/"];
  public static readonly xhrResource: string = "xhr";
  public static readonly serviceWorkerHeader: string = "service-worker";
  public static readonly serviceWorkerScript: string = "script";
  public static readonly serviceWorkerPolicy: string = "connect-src http: https: data: blob:";
  public static readonly nullOrigin: string = "null";
  public static readonly webSocketResource: string = "webSocket";
  public static readonly pingToHeader: string = "ping-to";
  public static readonly cookieHeader: string = "cookie";
  public static readonly cookieSeparator: string = "; ";
  public static readonly cookieValueSeparator: string = "=";
  public static readonly cookiesOfOwnSite: ReadonlySet<string> = new Set(["strict"]);
  public static readonly cookiesOfOwnSiteAndLinks: ReadonlySet<string> = new Set(["strict", "lax", "unspecified"]);
  public static readonly crossSite: string = "cross-site";
  public static readonly fetchSiteHeader: string = "sec-fetch-site";
  public static readonly originHeader: string = "origin";
  public static readonly safeMethods: ReadonlySet<string> = new Set(["GET", "HEAD"]);
  public static readonly sameOrigin: string = "same-origin";
  public static readonly setCookieHeader: string = "set-cookie";
  public static readonly refererHeader: string = "referer";
  public static readonly globalPrivacyControlHeader: string = "Sec-GPC";
  public static readonly globalPrivacyControlOn: string = "1";
  public static readonly globalPrivacyControlScript: string =
    "Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true, configurable: true, enumerable: true })";
  public static readonly frameTarget: string = "iframe";
  public static readonly workerTarget: string = "worker";
  public static readonly serviceWorkerTarget: string = "service_worker";
  public static readonly workerPreloadType: "service-worker" = "service-worker";
  public static readonly workerPreloadFile: string = "../worker-preload.cjs";
  public static readonly workerStatusEvent: "running-status-changed" = "running-status-changed";
  public static readonly workerStarting: string = "starting";
  public static readonly workerScriptChannel: string = "desktop:workerScript";
  public static readonly workerScriptFailedChannel: string = "desktop:workerScriptFailed";
  public static readonly plainProtocols: readonly string[] = ["http:", "ws:"];
  public static readonly secureScheme: string = "https:";
  public static readonly siteDataTypes: readonly ("cookies" | "localStorage" | "indexedDB" | "cache" | "serviceWorkers" | "fileSystems" | "webSQL")[] =
    ["cookies", "localStorage", "indexedDB", "cache", "serviceWorkers", "fileSystems", "webSQL"];
  public static readonly answerDataTypes: readonly ["cache"] = ["cache"];
  public static readonly rangeHeader: string = "range";
  public static readonly unmodifiedSinceHeader: string = "if-unmodified-since";
  public static readonly webViewCacheFile: string = "noldova-web-view-cache.txt";
  public static readonly replaceFileFlag: string = "w";
  public static readonly cacheInUse: string = "In use";
  public static readonly cacheEndedCleanly: string = "Ended cleanly";
  public static readonly cacheStopLimit: number = 1000;
  public static readonly cacheMarkAhead: number = 365 * 24 * 60 * 60 * 1000;
  public static readonly unreachedRequestErrors: ReadonlySet<string> = new Set(["net::ERR_NAME_NOT_RESOLVED", "net::ERR_INTERNET_DISCONNECTED",
    "net::ERR_CONNECTION_REFUSED", "net::ERR_ADDRESS_UNREACHABLE", "net::ERR_CONNECTION_TIMED_OUT", "net::ERR_CACHE_MISS"]);
  public static readonly emptyPage: string = "data:text/html,";
  public static readonly storageReaderClosedMessage: string = "The storage reader is closed.";
  public static readonly dottedHostPattern: RegExp = /\.(?::\d+)?\/?$/;
  public static readonly leadingDotPattern: RegExp = /^\./;
  public static readonly storedSiteMilliseconds: number = 5_000;
  public static readonly getUsageMethod: string = "Storage.getUsageAndQuota";
  public static readonly usageField: string = "usage";
  public static readonly getStorageItemsMethod: string = "DOMStorage.getDOMStorageItems";
  public static readonly requestDatabaseNamesMethod: string = "IndexedDB.requestDatabaseNames";
  public static readonly databaseNamesField: string = "databaseNames";
  public static readonly privacyField: string = "privacy";
  public static readonly webViewPrivacyTimeout: number = 2_000;
  public static readonly webViewScriptTimeout: number = 500;
  public static readonly webViewPrintTimeout: number = 2_000;
  public static readonly unsavedPdfTimeout: number = 2_000;
  public static readonly contentPolicyHeader: string = "content-security-policy";
  public static readonly noDialogsPolicy: string = "sandbox allow-downloads allow-forms allow-orientation-lock allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-presentation allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation allow-top-navigation-to-custom-protocols";
  public static readonly webViewEngineLate: string = "the engine did not answer in time";
  public static readonly printWrapperName: string = "wrapper";
  public static readonly printRuleName: string = "rule";
  public static readonly networkDomain: string = "Network";
  public static readonly networkDomainPrefix: string = "Network.";
  public static readonly networkEnableMethod: string = "Network.enable";
  public static readonly networkDisableMethod: string = "Network.disable";
  public static readonly quietNetworkBuffers: JsonObject = { maxTotalBufferSize: 0, maxResourceBufferSize: 0, maxPostDataSize: 0 };
  public static readonly setCookieControlsMethod: string = "Network.setCookieControls";
  public static readonly skipServiceWorkersMethod: string = "Network.setBypassServiceWorker";
  public static readonly bypassField: string = "bypass";
  public static readonly setAutoAttachMethod: string = "Target.setAutoAttach";
  public static readonly debuggerEnableMethod: string = "Debugger.enable";
  public static readonly debuggerDisableMethod: string = "Debugger.disable";
  public static readonly setBreakpointsActiveMethod: string = "Debugger.setBreakpointsActive";
  public static readonly setBlackboxPatternsMethod: string = "Debugger.setBlackboxPatterns";
  public static readonly everyScript: object = { patterns: ["."], skipAnonymous: true };
  public static readonly debuggerPausedEvent: string = "Debugger.paused";
  public static readonly attachedToTargetEvent: string = "Target.attachedToTarget";
  public static readonly detachedFromTargetEvent: string = "Target.detachedFromTarget";
  public static readonly workerRestartedEvent: string = "Inspector.targetReloadedAfterCrash";
  public static readonly sessionIdField: string = "sessionId";
  public static readonly runIfWaitingMethod: string = "Runtime.runIfWaitingForDebugger";
  public static readonly disableScriptsMethod: string = "Emulation.setScriptExecutionDisabled";
  public static readonly takeKeysMethod: string = "WebAuthn.enable";
  public static readonly leaveKeysMethod: string = "WebAuthn.disable";
  public static readonly goneDocumentErrors: readonly string[] = ["No frame for given id found", "Frame with the given id was not found", "Could not create isolated world"];
  public static readonly goneFrameErrors: readonly string[] = ["Session with given id not found", "target closed", "No target available", "Inspected target navigated or closed"];
  public static readonly goneWheelErrors: readonly string[] = [...Resources.goneFrameErrors, ...Resources.goneDocumentErrors, "Cannot find context with specified id"];
  public static readonly goneVideoErrors: readonly string[] = [...Resources.goneWheelErrors, "Could not find object with given id"];
  public static readonly goneFilePageErrors: readonly string[] = [...Resources.goneFrameErrors, "Cannot find context with specified id", "No frame for given id found"];
  public static readonly willFrameNavigateEvent: "will-frame-navigate" = "will-frame-navigate";
  public static readonly didStopLoadingEvent: "did-stop-loading" = "did-stop-loading";
  public static readonly domReadyEvent: "dom-ready" = "dom-ready";
  public static readonly didNavigateEvent: "did-navigate" = "did-navigate";
  public static readonly didFrameFinishLoadEvent: "did-frame-finish-load" = "did-frame-finish-load";
  public static readonly didFrameNavigateEvent: "did-frame-navigate" = "did-frame-navigate";
  public static readonly didNavigateInPageEvent: "did-navigate-in-page" = "did-navigate-in-page";
  public static readonly pageTitleUpdatedEvent: "page-title-updated" = "page-title-updated";
  public static readonly willPreventUnloadEvent: "will-prevent-unload" = "will-prevent-unload";
  public static readonly didFailLoadEvent: "did-fail-load" = "did-fail-load";
  public static readonly certificateErrorEvent: "certificate-error" = "certificate-error";
  public static readonly selectClientCertificateEvent: "select-client-certificate" = "select-client-certificate";
  public static readonly loginEvent: "login" = "login";
  public static readonly willDownloadEvent: "will-download" = "will-download";
  public static readonly downloadUpdatedEvent: "updated" = "updated";
  public static readonly downloadDoneEvent: "done" = "done";
  public static readonly runningField: string = "running";
  public static readonly downloadProgressingState: string = "progressing";
  public static readonly downloadCompletedState: string = "completed";
  public static readonly downloadCancelledState: string = "cancelled";
  public static readonly downloadInterruptedState: string = "interrupted";
  public static readonly webViewDownloadName: string = "download";
  public static readonly pictureMedia: string = "image";
  public static readonly pictureSchemes: readonly string[] = ["http:", "https:", "data:", "blob:"];
  public static readonly pictureEndings: ReadonlyMap<string, readonly [string, ...string[]]> = new Map<string, readonly [string, ...string[]]>([
    ["image/png", [".png"]],
    ["image/apng", [".png", ".apng"]],
    ["image/jpeg", [".jpg", ".jpeg", ".jfif"]],
    ["image/jpg", [".jpg", ".jpeg", ".jfif"]],
    ["image/gif", [".gif"]],
    ["image/webp", [".webp"]],
    ["image/avif", [".avif"]],
    ["image/svg+xml", [".svg"]],
    ["image/bmp", [".bmp"]],
    ["image/x-icon", [".ico", ".cur"]],
    ["image/vnd.microsoft.icon", [".ico", ".cur"]]
  ]);
  public static readonly pictureFileEndings: readonly string[] = [...Resources.pictureEndings.values()].flat();
  public static readonly scriptFileEndings: readonly string[] = [".php", ".asp", ".aspx", ".ashx", ".jsp", ".cgi"];
  public static readonly untypedFileTypes: readonly string[] = [String.empty, "application/octet-stream", "binary/octet-stream"];
  public static readonly pictureSourceLimit: number = 1000;
  public static readonly pictureMarkStart: string = "#noldova-save-";
  public static readonly pictureMarkLimit: number = 32;
  public static readonly pictureMarkLifetime: number = 120_000;
  public static readonly webViewDownloadNameLimit: number = 255;
  public static readonly webViewDownloadExtensionLimit: number = 32;
  public static readonly attributeProgram: string = "/usr/bin/xattr";
  public static readonly quarantineArguments: readonly string[] = ["-w", "com.apple.quarantine"];
  public static readonly webViewDownloadInterrupted: string = "The download was interrupted.";
  public static readonly webViewDownloadNotPicture: string = "The site didn't answer with a picture.";
  public static readonly webViewDownloadNotSaved: string = "The download couldn't be saved in the downloads folder.";
  public static readonly webViewDownloadNotSavedThere: string = "The download couldn't be saved in the chosen folder.";
  public static readonly webViewDownloadDiskFull: string = "The disk is full.";
  public static readonly webViewDownloadHeldName: string = "waiting";
  public static readonly webViewDownloadRoomFloor: number = 1024 * 1024;
  public static readonly fullDiskErrorCode: string = "ENOSPC";
  public static readonly fullDiskErrorCodes: readonly string[] = ["EDQUOT", "ENOSPC"];
  public static readonly fullQuotaErrorCode: string = "EDQUOT";
  public static readonly readOnlyErrorCode: string = "EROFS";
  public static readonly startSpaceBytes: number = 100_000_000;
  public static readonly profileSocketLink: string = "SingletonSocket";
  public static readonly windowsProfileLockFile: string = "lockfile";
  public static readonly profileHeldCodes: readonly string[] = ["EBUSY"];
  public static readonly profileFreeCodes: readonly string[] = ["ENOENT", "ENOTDIR", "ECONNREFUSED"];
  public static readonly connectEvent: string = "connect";
  public static readonly windowsZoneStream: string = ":Zone.Identifier";
  public static readonly otherDriveErrorCode: string = "EXDEV";
  public static readonly webViewDownloadFolderPrefix: string = ".download-";
  public static readonly webViewDownloadFileRemoval: RmOptions = { force: true };
  public static readonly webViewDownloadCopyChunk: number = 1024 * 1024;
  public static readonly webViewDownloadMoveAttempts: number = 40;
  public static readonly webViewDownloadMoveDelay: number = 50;
  public static readonly webViewDownloadProgressInterval: number = 250;
  public static readonly webViewEngineFolder: string = "downloads";
  public static readonly webViewEngineFolderMode: number = 0o700;
  public static readonly webViewEngineFilePattern: RegExp = /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.tmp|\.[a-z0-9.-]+\.[a-z0-9]{6})$/iu;
  public static readonly webViewEngineFileDelay: number = 5000;
  public static readonly webViewChoiceByteLimit: number = 64 * 1024 * 1024;
  public static readonly webViewChoiceCheckInterval: number = 250;
  public static readonly detachEvent: "detach" = "detach";
  public static readonly webViewReplyNotObject: string = "The engine's reply is not an object.";
  public static readonly sitesClosedReason: string = "Sites don't open in this copy of the app, because the system doesn't let it use the browser's sandbox. Only the person can change that, and the app's window tells them how.";
  public static readonly unsavedPdf: string = "This PDF has changes the person hasn't saved. Ask them to save it first. If they already did, ask them to load the page again.";
  public static readonly silentPdf: string = "This PDF didn't answer in time, so it may hold changes the person hasn't saved. Try again, or ask them.";
  public static readonly devicesInUse: string = "This page was allowed to use the camera or microphone. The person has to load it again first.";
  public static readonly pagePausedUnsent: string = "The person has paused the page in the developer tools, so nothing was sent. Try again once they let it go on.";
  public static readonly pagePausedSent: string = "The person paused the page in the developer tools. This may already have reached the page, so read the page again before you repeat it.";
  public static readonly pauseQuestion: string = "1";
  public static readonly pauseQuestionTimeout: number = 2000;
  public static readonly focusEmulationRefused: string = "The host owns focus emulation, so a module may not send Emulation.setFocusEmulationEnabled.";
  public static readonly webViewLost: string = "A web view lost its defaults, so it was closed.";
  public static readonly webViewBatchLimit: number = 64;
  public static readonly webViewBlockingRequestTimeout: number = 1_000;
  public static readonly webViewCommitTimeout: number = 10_000;
  public static readonly stuckPageTimeout: number = 2_000;
  public static readonly stuckPageStep: number = 500;
  public static readonly stuckPageScript: string = "true";
  public static readonly endScriptMethod: string = "Runtime.terminateExecution";
  public static readonly statusesWithoutPage: readonly number[] = [204, 205];
  public static readonly abortedRequestError: string = "net::ERR_ABORTED";
  public static readonly blockedRequestError: string = "net::ERR_BLOCKED_BY_CLIENT";
  public static readonly noBufferSpaceError: string = "net::ERR_NO_BUFFER_SPACE";
  public static readonly maximumFeedTries: number = 3;
  public static readonly webViewFilterTimeout: number = 500;
  public static readonly maximumFilterBatch: number = 64;
  public static readonly maximumFilterBatchLength: number = 262_144;
  public static readonly webViewInjectTimeout: number = 1_500;
  public static readonly redirectStatuses: readonly number[] = [301, 302, 303, 307, 308];
  public static readonly signInStatuses: readonly number[] = [401, 407];
  public static readonly userCssOrigin: "user" = "user";
  public static readonly removeScriptMethod: string = "Page.removeScriptToEvaluateOnNewDocument";
  public static readonly exceptionDetailsField: string = "exceptionDetails";
  public static readonly workerScriptFailed: string = "the profile's script failed in a worker";
  public static readonly scriptNotFound: string = "Script not found";
  public static readonly scriptUnidentified: string = "the engine gave it no identifier";
  public static readonly identifierField: string = "identifier";
  public static readonly webViewResourceTypes: ReadonlyMap<string, WebViewResourceType> = new Map([
    ["subFrame", WebViewResourceType.SubFrame], ["stylesheet", WebViewResourceType.Stylesheet], ["script", WebViewResourceType.Script], ["image", WebViewResourceType.Image],
    ["font", WebViewResourceType.Font], ["object", WebViewResourceType.Object], ["xhr", WebViewResourceType.Xhr], ["ping", WebViewResourceType.Ping],
    ["cspReport", WebViewResourceType.CspReport], ["media", WebViewResourceType.Media], ["webSocket", WebViewResourceType.WebSocket]
  ]);
  public static readonly addressField: string = "address";
  public static readonly descriptionField: string = "description";
  public static readonly isLoadingField: string = "isLoading";
  public static readonly canGoBackField: string = "canGoBack";
  public static readonly canGoForwardField: string = "canGoForward";
  public static readonly isPdfHiddenField: string = "isPdfHidden";
  public static readonly isUntrustedField: string = "isUntrusted";
  public static readonly certificateField: string = "certificate";
  public static readonly isStrictField: string = "isStrict";
  public static readonly fingerprintField: string = "fingerprint";
  public static readonly engineErrorPrefix: RegExp = /^net::/;
  public static readonly certificateProblems: ReadonlyMap<string, WebViewCertificateProblem> = new Map([
    ["ERR_CERT_AUTHORITY_INVALID", WebViewCertificateProblem.Untrusted],
    ["ERR_CERT_DATE_INVALID", WebViewCertificateProblem.Expired],
    ["ERR_CERT_COMMON_NAME_INVALID", WebViewCertificateProblem.WrongName]
  ]);
  public static readonly openableCertificateErrors: readonly string[] = [...Resources.certificateProblems.keys(),
    "ERR_CERT_WEAK_SIGNATURE_ALGORITHM", "ERR_CERT_WEAK_KEY", "ERR_CERT_VALIDITY_TOO_LONG", "ERR_CERTIFICATE_TRANSPARENCY_REQUIRED"];
  public static readonly requestField: string = "request";
  public static readonly isRedirectField: string = "isRedirect";
  public static readonly frameIdField: string = "frameId";
  public static readonly loaderIdField: string = "loaderId";
  public static readonly frameTreeField: string = "frameTree";
  public static readonly frameField: string = "frame";
  public static readonly versionField: string = "version";
  public static readonly reasonField: string = "reason";
  public static readonly stateField: string = "state";
  public static readonly stackField: string = "stack";
  public static readonly scriptField: string = "script";
  public static readonly parentIdField: string = "parentId";
  public static readonly navigationTypeField: string = "navigationType";
  public static readonly sameDocumentNavigationTypes: readonly string[] = ["sameDocument", "historySameDocument"];
  public static readonly hadRecentInputField: string = "hadRecentInput";
  public static readonly methodField: string = "method";
  public static readonly paramsField: string = "params";
  public static readonly isCutField: string = "isCut";
  public static readonly countField: string = "count";
  public static readonly paneField: string = "pane";
  public static readonly profileKeyField: string = "profileKey";
  public static readonly viewField: string = "view";
  public static readonly downloadField: string = "download";
  public static readonly menuField: string = "menu";
  public static readonly webViewMenuTextLimit: number = 16_384;
  public static readonly mediaWorld: string = "noldova.media";
  public static readonly moduleField: string = "module";
  public static readonly partitionField: string = "partition";
  public static readonly keysField: string = "keys";
  public static readonly isAttachedField: string = "isAttached";
  public static readonly timeoutField: string = "timeoutMilliseconds";
  public static readonly downloadRequest: string = "download";
  public static readonly newWindowRequest: string = "newWindow";
  public static readonly personInputTypes: readonly string[] = ["rawKeyDown", "keyDown", "mouseDown", "touchStart"];
  public static readonly personPressTypes: readonly string[] = ["mouseDown", "touchStart"];
  public static readonly touchStartType: string = "touchStart";
  public static readonly touchEndType: string = "touchEnd";
  public static readonly tapBreakTypes: readonly string[] = ["touchCancel", "gestureScrollBegin", "gesturePinchBegin"];
  public static readonly everyFrameMouseTypes: readonly string[] = ["mouseDown", "mouseUp"];
  public static readonly everyFrameKeyTypes: readonly string[] = ["rawKeyDown", "keyDown", "keyUp"];
  public static readonly buttonField: string = "button";
  public static readonly mouseUpType: IWebViewMouseEvent["type"] = "mouseUp";
  public static readonly mouseMoveType: IWebViewMouseEvent["type"] = "mouseMove";
  public static readonly heldMouseTypes: readonly IWebViewMouseEvent["type"][] = ["mouseDown", "mouseUp", "mouseMove"];
  public static readonly mouseButtons: readonly NonNullable<MouseInputEvent["button"]>[] = ["left", "middle", "right"];
  public static readonly pointTolerance: number = 1;
  public static readonly gestureScrollUpdateType: string = "gestureScrollUpdate";
  public static readonly noMouseButton: string = "none";
  public static readonly mouseLeaveType: string = "mouseLeave";
  public static readonly doubleClickSetting: string = "com.apple.mouse.doubleClickThreshold";
  public static readonly doubleSettingType: "double" = "double";
  public static readonly doubleClickTime: number = 500;
  public static readonly middleMouseButton: string = "middle";
  public static readonly mainMouseButton: NonNullable<MouseInputEvent["button"]> = "left";
  public static readonly heldButtonModifiers: Readonly<Record<NonNullable<MouseInputEvent["button"]>, NonNullable<MouseInputEvent["modifiers"]>[number]>> = {
    left: "leftbuttondown", middle: "middlebuttondown", right: "rightbuttondown"
  };
  public static readonly dispatchMouseEventMethod: string = "Input.dispatchMouseEvent";
  public static readonly buttonsField: string = "buttons";
  public static readonly clickCountField: string = "clickCount";
  public static readonly mouseCommandTypes: Readonly<Record<IWebViewMouseEvent["type"], string>> = { mouseDown: "mousePressed", mouseUp: "mouseReleased", mouseMove: "mouseMoved" };
  public static readonly mouseButtonBits: Readonly<Record<NonNullable<MouseInputEvent["button"]>, number>> = { left: 1, right: 2, middle: 4 };
  public static readonly mouseModifierBits: ReadonlyMap<NonNullable<MouseInputEvent["modifiers"]>[number], number> = new Map([["alt", 1], ["control", 2], ["meta", 4], ["shift", 8]] as const);
  public static readonly mouseModifiers: readonly NonNullable<MouseInputEvent["modifiers"]>[number][] = ["shift", "control", "alt", "meta"];
  public static readonly heldKeys: readonly ("shift" | "control" | "alt" | "meta")[] = ["shift", "control", "alt", "meta"];
  public static readonly nonActivatingKeys: readonly string[] = ["Escape", "Accel", "Alt", "AltGraph", "CapsLock", "Control", "Fn", "FnLock", "Hyper", "Meta", "NumLock", "ScrollLock", "Shift", "ShiftLevel5", "Super", "Symbol", "SymbolLock"];
  public static readonly relayedPressTypes: ReadonlyMap<string, string> = new Map([[Resources.dispatchMouseEventMethod, "mousePressed"], [Resources.dispatchTouchEventMethod, "touchStart"]]);
  public static readonly relayedReleaseTypes: ReadonlyMap<string, string> = new Map([[Resources.dispatchMouseEventMethod, "mouseReleased"]]);
  public static readonly touchPointsField: string = "touchPoints";
  public static readonly touchPointIdField: string = "id";
  public static readonly pressFreeInputMethods: readonly string[] = [Resources.dispatchMouseEventMethod, "Input.dispatchTouchEvent", "Input.dispatchKeyEvent", "Input.insertText"];
  public static readonly inputStartKind: string = "Start";
  public static readonly inputEndKind: string = "End";
  public static readonly inputPressKind: string = "Press";
  public static readonly inputRefocusKind: string = "Refocus";
  public static readonly inputRenewKind: string = "Renew";
  public static readonly inputTopEdgeKind: string = "TopEdge";
  public static readonly inputDismissedKind: string = "Dismissed";
  public static readonly inputLinkKind: string = "Link";
  public static readonly inputSwipeKind: string = "Swipe";
  public static readonly linkField: string = "link";
  public static readonly linkPointerField: string = "pointer";
  public static readonly linkAddressInterval: number = 16;
  public static readonly linkRepeatInterval: number = 100;
  public static readonly linkAnswerLimit: number = 1000;
  public static readonly linkQuickLimit: number = 1000;
  public static readonly linkFrameLimit: number = 100;
  public static readonly linkWorld: string = "noldova.links";
  public static readonly linksField: string = "links";
  public static readonly isPointedField: string = "isPointed";
  public static readonly closedShadowRoot: string = "closed";
  public static readonly findLinksFunction: string = `function () {
  const links = [];
  const hosts = [];
  const roots = [this];
  for (const root of roots)
    for (const element of root.querySelectorAll(":hover, :focus-within")) {
      if (element.shadowRoot !== null)
        roots.push(element.shadowRoot);
      else if (/-|^(?:article|aside|blockquote|body|div|footer|h[1-6]|header|main|nav|p|section|span)$/.test(element.localName))
        hosts.push(element);
      if (element.matches(":any-link:is(:hover, :focus-visible)"))
        links.push({ address: String(typeof element.href === "string" ? element.href : URL.parse(element.href?.animVal, element.baseURI)?.href), isPointed: element.matches(":hover") });
      else if (/^(?:embed|object)$/.test(element.localName))
        links.push({ address: null, isPointed: element.matches(":hover") });
    }
  return { links, hosts };
}`;
  public static readonly pointedLinksScript: string = `new Promise(resolve => { requestAnimationFrame(resolve); setTimeout(resolve, ${Resources.linkFrameLimit}); }).then(() => (${Resources.findLinksFunction}).call(document))`;
  public static readonly readLinksFunction: string = "function () { return { links: this.links, hosts: this.hosts.length }; }";
  public static readonly readLinkHostFunction: string = "function (index) { return this.hosts[index]; }";
  public static readonly linkAddressLimit: number = 4096;
  public static readonly linkAddressCut: string = "…";
  public static readonly linkMovingMethods: readonly string[] = ["DOM.focus", "Runtime.evaluate", "Runtime.callFunctionOn"];
  public static readonly inputSitesHeldKind: string = "SitesHeld";
  public static readonly offersDebianPackageField: string = "offersDebianPackage";
  public static readonly inputSitesLeftKind: string = "SitesLeft";
  public static readonly inputMenuEndedKind: string = "MenuEnded";
  public static readonly clickDismissal: string = "Click";
  public static readonly escapeDismissal: string = "Escape";
  public static readonly navigationDismissal: string = "Navigation";
  public static readonly dismissalField: string = "dismissal";
  public static readonly dismissalWatchField: string = "watch";
  public static readonly dismissalReasonField: string = "reason";
  public static readonly fullScreenTopEdge: number = 4;
  public static readonly refreshZoomStep: number = 1.001;
  public static readonly fullScreenAnswerTimeout: number = 3000;
  public static readonly fullScreenCoverTimeout: number = 2000;
  public static readonly darkLeavingTime: number = 300;
  public static readonly darkLeavingStyles: string = `@keyframes nol-dark-leaving { from, to { visibility: visible; } } :root:not(:fullscreen, :has(:fullscreen))::after { content: '' !important;`
    + " display: block !important; position: fixed !important; inset: 0 !important; width: auto !important; height: auto !important; margin: 0 !important; background: #000 !important;"
    + " opacity: 1 !important; z-index: 2147483647 !important; pointer-events: none !important; visibility: hidden;"
    + ` animation: nol-dark-leaving ${Resources.darkLeavingTime}ms !important; }`;
  public static readonly fullScreenPaintedScript: string = `(() => {
    if (document.fullscreenElement !== null) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(${JSON.stringify(Resources.darkLeavingStyles)});
      document.adoptedStyleSheets.push(sheet);
      const look = setInterval(() => {
        if (document.fullscreenElement !== null)
          return;
        clearInterval(look);
        setTimeout(() => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter(t => t !== sheet); }, ${Resources.darkLeavingTime});
      }, ${Resources.darkLeavingTime});
    }
    return ${Resources.paintedScript};
  })()`;
  public static readonly fullScreenCoverShowTimeout: number = 500;
  public static readonly fullScreenCoverPaints: number = 2;
  public static readonly fullScreenCoverAddress: string = "data:text/html,<body style='background:%23000'>";
  public static readonly fullScreenCoverColor: string = "#000000";
  public static readonly networkReturnMilliseconds: number = 600_000;
  public static readonly recentInputMilliseconds: number = 5000;
  public static readonly pressOrderMilliseconds: number = 5000;
  public static readonly fromPressField: string = "fromPress";
  public static readonly isUnreachableField: string = "isUnreachable";
  public static readonly isProxiedField: string = "isProxied";
  public static readonly isAppPortField: string = "isAppPort";
  public static readonly isOnNetworkField: string = "isOnNetwork";
  public static readonly loadField: string = "load";
  public static readonly permissionsField: string = "permissions";
  public static readonly canRememberField: string = "canRemember";
  public static readonly fromLinkField: string = "fromLink";
  public static readonly linkBinding: string = "noldovaNoteLink";
  public static readonly fileBinding: string = "noldovaNoteFile";
  public static readonly fileWorld: string = "noldova.files";
  public static readonly fileDropScript: string = `(() => {
  let start = null;
  let source = null;
  let isTold = false;
  const isOwn = () => start !== null && !start.defaultPrevented && source.isConnected;
  const begin = event => {
    if (!event.isTrusted)
      return;
    start = event;
    source = event.composedPath()[0];
  };
  const end = event => {
    if (!event.isTrusted)
      return;
    start = null;
    isTold = false;
  };
  const refuse = event => {
    if (!event.isTrusted || !event.dataTransfer?.types.includes("Files") || isOwn())
      return;
    const hasFolder = event.type === "drop" && [...event.dataTransfer.items].some(t => t.webkitGetAsEntry()?.isDirectory);
    if (globalThis.noldovaTakesFiles === true && !hasFolder) {
      if (event.type === "drop" && event.dataTransfer.files.length > 0 && globalThis.noldovaGivenAt !== event.timeStamp) {
        globalThis.noldovaGivenAt = event.timeStamp;
        globalThis.noldovaNoteFile?.("filesGiven");
      }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    event.dataTransfer.dropEffect = "none";
    if (!isTold)
      globalThis.noldovaNoteFile?.(globalThis.noldovaTakesFiles === true ? "droppedFolder" : "");
    isTold = true;
  };
  const press = event => {
    if (event.isTrusted)
      globalThis.noldovaPressedAt = performance.now();
  };
  const listeners = { pointerdown: press, keydown: press, dragstart: begin, dragend: end, mousedown: end, mousemove: end, mouseup: end, dragenter: refuse, dragover: refuse, dragleave: refuse, drop: refuse };
  for (const [type, listener] of Object.entries(listeners))
    addEventListener(type, listener, true);
})()`;
  public static readonly framePressedScript: string = `performance.now() - globalThis.noldovaPressedAt <= ${Resources.recentInputMilliseconds}`;
  public static readonly readFileFieldScript: string = `function () {
  if (!(this instanceof HTMLInputElement) || this.type !== "file" || this.ownerDocument !== document)
    return undefined;
  return { accept: this.accept, multiple: this.multiple, wantsFolder: this.webkitdirectory, origin: globalThis.origin };
}`;
  public static readonly cancelFileFieldScript: string = `function () {
  if (this instanceof HTMLInputElement && this.ownerDocument === document)
    this.dispatchEvent(new Event("cancel", { bubbles: true }));
}`;
  public static readonly acceptField: string = "accept";
  public static readonly wantsFolderField: string = "wantsFolder";
  public static readonly backendNodeIdField: string = "backendNodeId";
  public static readonly objectField: string = "object";
  public static readonly objectIdField: string = "objectId";
  public static readonly functionDeclarationField: string = "functionDeclaration";
  public static readonly filesField: "files" = "files";
  public static readonly resolveNodeMethod: string = "DOM.resolveNode";
  public static readonly describeNodeMethod: string = "DOM.describeNode";
  public static readonly releaseObjectGroupMethod: string = "Runtime.releaseObjectGroup";
  public static readonly nodeField: string = "node";
  public static readonly objectGroupField: string = "objectGroup";
  public static readonly shadowRootsField: string = "shadowRoots";
  public static readonly shadowRootTypeField: string = "shadowRootType";
  public static readonly engineShadowRoot: string = "user-agent";
  public static readonly targetIdField: string = "targetId";
  public static readonly focusWorld: string = "noldova.focus";
  public static readonly focusedElementScript: string = "document.activeElement";
  public static readonly focusedInRootScript: string = "function () { return this.activeElement; }";
  public static readonly frameKeyFields: readonly string[] = ["type", "key", "code", "text", "unmodifiedText", "windowsVirtualKeyCode", "modifiers", "autoRepeat"];
  public static readonly keyNumberField: string = "windowsVirtualKeyCode";
  public static readonly callFunctionMethod: string = "Runtime.callFunctionOn";
  public static readonly setFilesMethod: string = "DOM.setFileInputFiles";
  public static readonly acceptedTypeLimit: number = 100;
  public static readonly acceptedExtensionPattern: RegExp = /^(?:\.[a-z0-9_+-]{1,32}){1,4}$/;
  public static readonly acceptedTypes: ReadonlyMap<string, readonly string[]> = new Map([
    ["image/*", ["jpg", "jpeg", "png", "gif", "webp", "avif", "heic", "heif", "bmp", "tif", "tiff", "svg", "ico"]],
    ["audio/*", ["mp3", "m4a", "aac", "wav", "ogg", "oga", "opus", "flac", "weba", "aif", "aiff"]],
    ["video/*", ["mp4", "m4v", "mov", "webm", "ogv", "mkv", "avi", "mpg", "mpeg", "3gp"]],
    ["image/jpeg", ["jpg", "jpeg"]],
    ["image/jpg", ["jpg", "jpeg"]],
    ["image/png", ["png"]],
    ["image/gif", ["gif"]],
    ["image/webp", ["webp"]],
    ["image/avif", ["avif"]],
    ["image/heic", ["heic"]],
    ["image/svg+xml", ["svg"]],
    ["audio/mpeg", ["mp3"]],
    ["video/mp4", ["mp4", "m4v"]],
    ["application/pdf", ["pdf"]],
    ["application/json", ["json"]],
    ["application/zip", ["zip"]],
    ["text/csv", ["csv"]],
    ["text/plain", ["txt"]]
  ]);
  public static readonly shownSiteLimit: number = 60;
  public static readonly pageFolderLimit: number = 10000;
  public static readonly anyExtension: string = "*";
  public static readonly savedPagesFilter: string = "Saved web pages";
  public static readonly refusedPageTitle: string = "Can't open this file";
  public static readonly refusedPageDetail: string = "Choose an .html, .htm or .xhtml file on this computer.";
  public static readonly pageFilesFilter: string = "Files this page accepts";
  public static readonly allFilesFilter: string = "All files";
  public static readonly uploadButton: string = "Upload";
  public static readonly pageFolderTooLarge: string = "It has more than 10,000 files and folders.";
  public static readonly pageFolderLeadsOut: string = "It has a link to a place outside the folder, so the page would get files you didn’t choose.";
  public static readonly pageFolderEmpty: string = "It has no files.";
  public static readonly pageFolderUnread: string = "It couldn’t be read.";
  public static readonly addBindingMethod: string = "Runtime.addBinding";
  public static readonly removeBindingMethod: string = "Runtime.removeBinding";
  public static readonly bindingCalledEvent: string = "Runtime.bindingCalled";
  public static readonly executionContextNameField: string = "executionContextName";
  public static readonly linkRecordWorld: string = "noldova.linkRecord";
  public static readonly linkRecordScript: string = `(() => { if (globalThis.noldovaTakeLink !== undefined) return; const keep = ${JSON.stringify(Resources.nonActivatingKeys)}; const span = ${Resources.recentInputMilliseconds}; let record = null; let relayedUntil = -Infinity; let isKeyRelayed = false; let press = null; let isWaiting = false; let early = []; const note = event => { const link = event.target instanceof Element ? event.target.closest("a[href], area[href]") : null; record = link === null || (event.detail === 0 && isKeyRelayed) ? null : { event, link, address: link.href, press }; }; const expect = event => { const at = early.findIndex(t => event.timeStamp <= t.at); record = null; press = early[at]?.number ?? null; isWaiting = at < 0; early = isWaiting ? [] : early.slice(at + 1); }; const forget = () => { record = null; press = null; isWaiting = false; early = []; }; const mark = event => { if (event.isTrusted) isKeyRelayed = event.timeStamp <= relayedUntil; }; addEventListener("pointerdown", event => { if (event.isTrusted) { expect(event); isKeyRelayed = false; } }, true); addEventListener("keydown", event => { mark(event); if (!event.isTrusted || keep.includes(event.key)) return; if (event.repeat) record = null; else expect(event); }, true); addEventListener("keypress", mark, true); addEventListener("keyup", mark, true); addEventListener("click", event => { if (event.isTrusted) note(event); }, true); addEventListener("auxclick", event => { if (event.isTrusted && event.button === 1) note(event); }, true); globalThis.noldovaForgetLink = forget; globalThis.noldovaNotePress = number => { press = isWaiting ? number : null; if (isWaiting && record !== null) record.press = number; if (!isWaiting) early = [...early.filter(t => performance.now() - t.at <= span), { number, at: performance.now() }]; isWaiting = false; }; globalThis.noldovaExpectKeys = () => { forget(); relayedUntil = performance.now() + span; }; const plain = address => { const url = URL.parse(address); if (url === null) return address; url.username = url.password = ""; return url.href; }; const matches = address => record !== null && performance.now() - record.event.timeStamp <= span && !record.event.defaultPrevented && [record.address, plain(record.address)].includes(address); globalThis.navigation?.addEventListener("navigate", e => { if (!e.isTrusted) return; const pressed = e.userInitiated && matches(e.destination.url) && record.link === e.sourceElement; if (pressed || !e.destination.sameDocument) globalThis.${Resources.linkBinding}?.(pressed ? record.address : ""); }); globalThis.noldovaTakeLink = address => { const isLink = matches(address); if (isLink) record = null; return isLink; }; globalThis.noldovaTakePressedLink = (address, number) => { if (!matches(address)) return null; const isSame = record.press === number; record = null; return isSame; }; })()`;
  public static readonly expectKeysScript: string = "globalThis.noldovaExpectKeys?.()";
  public static readonly forgetLinkScript: string = "globalThis.noldovaForgetLink?.()";
  public static readonly downloadRequestLimit: number = 5;
  public static readonly downloadRequestMilliseconds: number = 1000;
  public static readonly unpressedDownloadLimit: number = 3;
  public static readonly pressedDownloadLimit: number = 3;
  public static readonly newWindowRequestLimit: number = 5;
  public static readonly formField: string = "form";
  public static readonly linkPressField: string = "linkPress";
  public static readonly rawDataType: "rawData" = "rawData";
  public static readonly ledAddressLimit: number = 500;
  public static readonly isLedField: string = "isLed";
  public static readonly sentFormLimit: number = 1_048_576;
  public static readonly sentFormMilliseconds: number = 60_000;
  public static readonly tabDispositions: readonly string[] = ["foreground-tab", "background-tab"];
  public static readonly newWindowDisposition: string = "new-window";
  public static readonly featureSeparator: string = ",";
  public static readonly featureValueSeparator: string = "=";
  public static readonly noOpenerFeatures: readonly string[] = ["noopener", "noreferrer"];
  public static readonly newWindowRequestMilliseconds: number = 1000;
  public static readonly refusalMilliseconds: number = 1000;
  public static readonly permissionRequest: string = "permission";
  public static readonly systemPermissionRequest: string = "systemPermission";
  public static readonly fileChooserRequest: string = "fileChooser";
  public static readonly droppedFolderRequest: string = "droppedFolder";
  public static readonly filesGivenNote: string = "filesGiven";
  public static readonly folderWithoutSiteRequest: string = "folderWithoutSite";
  public static readonly authenticationRequest: string = "authentication";
  public static readonly isProxyField: string = "isProxy";
  public static readonly isSecureField: string = "isSecure";
  public static readonly isRetryField: string = "isRetry";
  public static readonly portField: string = "port";
  public static readonly realmField: string = "realm";
  public static readonly certificateRequest: string = "certificate";
  public static readonly nestedViewRequest: string = "nestedView";
  public static readonly printRequest: string = "print";
  public static readonly boxRequest: string = "box";
  public static readonly runDialogEvent: string = "-run-dialog";
  public static readonly cancelDialogsEvent: string = "-cancel-dialogs";
  public static readonly boxKind: string = "Box";
  public static readonly boxEndedKind: string = "BoxEnded";
  public static readonly boxField: string = "box";
  public static readonly hostField: string = "host";
  public static readonly boxKinds: ReadonlyMap<string, WebViewBoxKind> = new Map([["alert", WebViewBoxKind.Message], ["confirm", WebViewBoxKind.Confirm], ["prompt", WebViewBoxKind.Prompt]]);
  public static readonly presetField: string = "preset";
  public static readonly offersStopField: string = "offersStop";
  public static readonly outcomeField: string = "outcome";
  public static readonly stopsField: string = "stops";
  public static readonly webViewBoxPresetLimit: number = 10_240;
  public static readonly webViewBoxShownMilliseconds: number = 3_000;
  public static readonly webViewBoxRefusalLimit: number = 10;
  public static readonly webViewBoxRefusalMilliseconds: number = 100;
  public static readonly webViewBoxRefusalSpanMilliseconds: number = 1_000;
  public static readonly boxRefusedText: string = "alert(), confirm() or prompt() was refused.";
  public static readonly boxRefusedScript: string = `console.warn(${JSON.stringify(Resources.boxRefusedText)})`;
  public static readonly stopBoxesLabel: string = "Don’t show more boxes from this page";
  public static readonly popUpBoxLineLimit: number = 15;
  public static readonly popUpBoxTextLimit: number = 1_000;
  public static readonly promptEventSuffix: string = ".prompt";
  public static readonly formWorld: string = "noldova.forms";
  public static readonly formBinding: string = "noldovaNoteSecret";
  public static readonly formBindingParams: object = { [Resources.nameField]: Resources.formBinding, [Resources.executionContextNameField]: Resources.formWorld };
  public static readonly historySwipeScript: string = `(() => {
  let last = -Infinity;
  let isFree = false;
  const places = new WeakMap();
  const roots = new WeakSet();
  const { visualViewport: view } = globalThis;
  let viewedAt = -Infinity;
  const remember = (element, at) => places.set(element, { left: element.scrollLeft, at });
  const hasMoved = (element, since) => {
    const isElsewhere = element.scrollLeft !== (places.get(element)?.left ?? 0);
    if (isElsewhere)
      remember(element, Date.now());
    return isElsewhere || places.get(element)?.at >= since;
  };
  const noteScroll = event => {
    const element = event.target === document ? document.scrollingElement : event.target;
    if (element instanceof Element)
      hasMoved(element, Infinity);
  };
  const hasView = (delta, since) => viewedAt >= since || (delta < 0 ? view.offsetLeft >= 1 : view.offsetLeft < innerWidth * (1 - 1 / view.scale) - 1);
  const watch = path => {
    for (const root of path.filter(t => t instanceof ShadowRoot && !roots.has(t))) {
      roots.add(root);
      root.addEventListener("scroll", noteScroll, { capture: true, passive: true });
    }
    for (const element of path.filter(t => t instanceof Element && !places.has(t) && t.getRootNode() instanceof ShadowRoot))
      remember(element, -Infinity);
  };
  const tell = (event, isLeft) => globalThis.noldovaNoteHistory?.(JSON.stringify({ sideways: event.deltaX, down: event.deltaY, isFree: isLeft, isInner: parent !== self }));
  const keeps = (element, delta, since) => {
    const { direction, overflowX, overscrollBehaviorX } = getComputedStyle(element);
    const isRoot = element === document.scrollingElement;
    const room = element.scrollWidth - element.clientWidth;
    const isScroller = isRoot ? !["hidden", "clip"].includes(overflowX) : ["auto", "scroll"].includes(overflowX);
    if (isRoot && hasView(delta, since))
      return true;
    if (overscrollBehaviorX !== "auto" && (isRoot || isScroller || element === document.body))
      return true;
    const start = direction === "rtl" ? element.scrollLeft + room : element.scrollLeft;
    return isScroller && room >= 1 && (hasMoved(element, since) || (delta < 0 ? start >= 1 : start <= room - 1));
  };
  globalThis.noldovaKeepsSideways = (element, delta, since) => {
    for (let at = element; at; at = at.assignedSlot ?? at.parentElement ?? at.getRootNode().host)
      if (keeps(at, delta, since))
        return true;
    return false;
  };
  addEventListener("scroll", noteScroll, { capture: true, passive: true });
  view.addEventListener("scroll", () => { viewedAt = Date.now(); }, { passive: true });
  addEventListener("pointerover", event => watch(event.composedPath()), { capture: true, passive: true });
  addEventListener("wheel", event => {
    if (!event.isTrusted || event.ctrlKey || event.deltaX === 0 && event.deltaY === 0)
      return;
    const isNew = event.timeStamp - last > ${Resources.swipePauseTime};
    last = event.timeStamp;
    if (isNew) {
      isFree = !event.shiftKey && Math.abs(event.deltaX) > Math.abs(event.deltaY) && !event.composedPath().some(t => t instanceof Element && keeps(t, event.deltaX, Infinity));
      if (!isFree)
        tell(event, false);
    }
    if (isFree)
      setTimeout(() => tell(event, !event.defaultPrevented));
  }, { capture: true, passive: true });
})();`;
  public static readonly videoBinding: string = "noldovaNoteVideo";
  public static readonly videoEventSuffix: string = ".video";
  public static readonly videoLeaveEventSuffix: string = ".leave";
  public static readonly videoHearEventSuffix: string = ".hear";
  public static readonly videoPauseTimeout: number = 150;
  public static readonly videoTakeMemory: number = 1000;
  public static readonly userGestureField: string = "userGesture";
  public static readonly videoButtonWidth: number = 300;
  public static readonly videoButtonHeight: number = 170;
  public static readonly videoButtonSize: number = 32;
  public static readonly videoButtonGap: number = 12;
  public static readonly videoButtonWait: number = 100;
  public static readonly videoButtonRest: number = 3000;
  public static readonly videoButtonText: string = "Picture in picture";
  public static readonly videoLookInterval: number = 50;
  public static readonly videoLookLimit: number = 2000;
  public static readonly videoDepthLimit: number = 20;
  public static readonly videoFollowScript: string = "globalThis.noldovaFollowVideo?.(document) ?? null";
  public static readonly videoFollowInRootScript: string = "function () { return globalThis.noldovaFollowVideo(this); }";
  public static readonly videoWatchAgainScript: string = "globalThis.noldovaWatchVideos?.()";
  public static readonly agentInputMemory: number = 1000;
  public static readonly documentOpenedEvent: string = "Page.documentOpened";
  public static readonly keyAskEventSuffix: string = ".key";
  public static readonly keyEndEventSuffix: string = ".keyEnd";
  public static readonly keyStopEventSuffix: string = ".keyStop";
  public static readonly keyHoldEventSuffix: string = ".keyHold";
  public static readonly keyTellInterval: number = 50;
  public static readonly keyAccountNameLimit: number = 200;
  public static readonly keyAccountsLimit: number = 100;
  public static readonly keyBoxAccountsLimit: number = 4;
  public static readonly earlyKeyAccountsLimit: number = 1000;
  public static readonly keyBoxNameLimit: number = 80;
  public static readonly keyBoxMoreButton: string = "More accounts…";
  public static readonly keyLookScript: string = "true";
  public static readonly keyStopScript: string = "globalThis.noldovaStopKeys?.()";
  public static readonly keyRefusedText: string = "The operation either timed out or was not allowed. See: https://www.w3.org/TR/webauthn-2/#sctn-privacy-considerations-client.";
  public static readonly keyNotForAgentText: string = "The page gets no security key or passkey: an agent controls it.";
  public static readonly passkeyCapabilities: readonly string[] = ["conditionalCreate", "conditionalGet", "hybridTransport", "passkeyPlatformAuthenticator", "userVerifyingPlatformAuthenticator"];
  public static readonly selectWebAuthnAccountEvent: "select-webauthn-account" = "select-webauthn-account";
  public static readonly frameOriginField: string = "frameOrigin";
  public static readonly accountsField: string = "accounts";
  public static readonly videoRefusedText: string = "The video stays in the page: an agent controls it.";
  public static readonly isAskedBackField: string = "isAskedBack";
  public static readonly wheelBindingParams: object = { [Resources.nameField]: Resources.wheelBinding, [Resources.executionContextNameField]: Resources.wheelWorld };
  public static readonly historyBindingParams: object = { [Resources.nameField]: Resources.historyBinding, [Resources.executionContextNameField]: Resources.historyWorld };
  public static readonly isUnsentField: string = "isUnsent";
  public static readonly isLostField: string = "isLost";
  public static readonly methodsWithoutBody: readonly string[] = ["GET", "HEAD", "OPTIONS"];
  public static readonly formReadScript: string = "noldovaForms()";
  public static readonly formSettledScript: string = "noldovaFormsSettled()";
  public static readonly formPlainTypes: readonly string[] = ["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"];
  public static readonly formSecretTokens: readonly string[] = ["one-time-code", "current-password", "new-password"];
  public static readonly formCodeWords: readonly string[] = ["csc", "cvn", "cvd"];
  public static readonly formCardWords: readonly string[] = ["cardnumber", "cardnum", "cardno", "cardcode", "cardcsc", "cardverification", "creditcard", "debitcard", "ccnumber", "ccnum", "ccno", "cvc", "cvv", "securitycode", "kartennummer", "kartennr", "kreditkarte", "prüfnummer", "prüfziffer", "sicherheitscode", "numérodecarte", "numérodelacarte", "numérocarte", "numcarte", "cartebancaire", "cartedecrédit", "cryptogramme", "codedesécurité", "codesécurité", "númerodetarjeta", "númerodelatarjeta", "númerotarjeta", "numtarjeta", "tarjetadecrédito", "tarjetadedébito", "códigodeseguridad", "códigoseguridad", "numerodellacarta", "numerodicarta", "numerocarta", "cartadicredito", "cartadidebito", "codicedisicurezza", "codicesicurezza", "númerodocartão", "númerodecartão", "númerocartão", "cartãodecrédito", "cartãodedébito", "códigodesegurança", "códigosegurança", "kaartnummer", "creditkaart", "beveiligingscode", "veiligheidscode", "numerkarty", "kartakredytowa", "kartykredytowej", "kodzabezpieczający", "kodbezpieczeństwa", "номеркарты", "кредитнаякарта", "банковскаякарта", "кодбезопасности", "кодпроверкикарты", "numărulcardului", "numărcard", "carddecredit", "carddedebit", "coduldesecuritate", "coddesecuritate", "カード番号", "クレジットカード", "セキュリティコード"];
  public static readonly formScript: string = `(() => {
  if (Object.hasOwn(globalThis, "noldovaForms"))
    return;
  const plainTypes = ${JSON.stringify(Resources.formPlainTypes)};
  const tokens = ${JSON.stringify(Resources.formSecretTokens)};
  const codes = ${JSON.stringify(Resources.formCodeWords)};
  const normalize = text => text.normalize("NFKD").replace(/\\p{M}/gu, "").toLowerCase();
  const words = ${JSON.stringify(Resources.formCardWords)}.map(normalize);
  const queryAll = Document.prototype.querySelectorAll;
  const body = Object.getOwnPropertyDescriptor(Document.prototype, "body").get.call(document);
  const script = [...crypto.getRandomValues(new Uint32Array(4))].join("-");
  const page = document;
  const passwords = new WeakSet();
  const edited = new WeakSet();
  const names = new Set();
  const typed = new Set();
  const sealed = new WeakSet();
  const isLate = body?.hasChildNodes() === true;
  let changedAt = -Infinity;
  let state = body?.hasChildNodes() ? "Unknown" : "Clean";
  const tell = () => {
    if (state !== "Secret")
      globalThis.${Resources.formBinding}?.(script);
    state = "Secret";
  };
  const isText = node => node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement && !plainTypes.includes(node.type);
  const namesOf = field => [field.name && "name " + field.name, field.id && "id " + field.id].filter(Boolean);
  const notePassword = field => {
    passwords.add(field);
    namesOf(field).forEach(name => names.add(name));
  };
  const passes = digits => [...digits].reverse().reduce((sum, digit, index) => sum + (index % 2 === 0 ? Number(digit) : Number(digit) * 2 % 10 + Math.floor(Number(digit) / 5)), 0) % 10 === 0;
  const hasCard = text => [...text.matchAll(/\\d(?:[\\u00a0 -]{0,3}\\d){12,}/g)].some(([run]) => {
    const groups = run.split(/\\D+/);
    return groups.some((_, start) => {
      let digits = "";
      return groups.slice(start, start + 19).some(group => {
        digits += group;
        return digits.length >= 13 && digits.length <= 19 && passes(digits);
      });
    });
  });
  const saysCard = field => [field.name, field.id, field.placeholder, field.getAttribute("aria-label") ?? "", ...[...field.labels ?? []].map(label => label.textContent.slice(0, 200))].map(normalize)
    .some(text => codes.some(code => text.split(/[^\\p{L}\\p{N}]+/u).includes(code)) || words.some(word => text.replace(/[^\\p{L}\\p{N}]/gu, "").includes(word)));
  const isSecret = field => {
    if (field.type === "password")
      notePassword(field);
    return field.value !== "" && (passwords.has(field) || namesOf(field).some(name => names.has(name))
      || (field.getAttribute("autocomplete") ?? "").toLowerCase().split(/\\s+/).some(token => token.startsWith("cc-") || tokens.includes(token))
      || getComputedStyle(field).getPropertyValue("-webkit-text-security") !== "none" || hasCard(field.value) || saysCard(field));
  };
  const runs = (fields, fits) => fields.reduce((found, field) => {
    if (fits(field))
      found.at(-1).push(field);
    else
      found.push([]);
    return found;
  }, [[]]);
  const hasRow = fields => runs(fields, field => /^\\d{1,6}$/.test(field.value)).some(run => hasCard(run.map(field => field.value).join("-")))
    || runs(fields, field => field.maxLength === 1).some(run => run.length >= 4 && run.some(field => /^\\d$/.test(field.value)));
  const elementsOf = root => [...root === document ? queryAll.call(document, "*") : root.querySelectorAll("*")].filter(node => !(node instanceof HTMLFormElement));
  const isControl = node => node.localName.includes("-") && node.matches(":enabled, :disabled");
  const isEditable = node => node.isContentEditable === true;
  const toggles = new MutationObserver(records => records.filter(t => t.oldValue?.toLowerCase() === "password" && isText(t.target)).forEach(({ target }) => {
    notePassword(target);
    if (target.value !== "")
      tell();
  }));
  const watch = (root, elements) => {
    toggles.observe(root, { subtree: true, attributes: true, attributeFilter: ["type"], attributeOldValue: true });
    elements.filter(node => isText(node) && node.type === "password").forEach(notePassword);
  };
  const watchAll = root => {
    const elements = elementsOf(root);
    watch(root, elements);
    elements.filter(node => node.shadowRoot !== null).forEach(node => watchAll(node.shadowRoot));
  };
  const scan = root => {
    const elements = elementsOf(root);
    watch(root, elements);
    const fields = elements.filter(isText);
    const states = fields.map(isSecret).includes(true) || hasRow(fields) ? ["Secret"] : [];
    let hasControl = elements.some(node => /^(?:input|textarea|select|button)$/.test(node.localName) && node.type !== "hidden");
    let hasEditable = elements.some(isEditable);
    for (const node of elements) {
      const inner = node.shadowRoot === null ? null : scan(node.shadowRoot);
      if (inner !== null)
        states.push(inner.state);
      if (isControl(node) && (inner?.hasControl !== true || inner.hasEditable || edited.has(node) || isEditable(node) || [...node.querySelectorAll("*")].some(isEditable)))
        states.push("Unknown");
      hasControl ||= isControl(node) && inner?.hasControl === true;
      hasEditable ||= inner?.hasEditable === true;
    }
    return { state: ["Secret", "Unknown"].find(t => states.includes(t)) ?? "Clean", hasControl, hasEditable };
  };
  const noteTyped = (event, field) => {
    if (!event.isTrusted || event.type !== "input" || !(field instanceof Element))
      return;
    const isArea = isEditable(field);
    if (!isArea && !/^(?:input|textarea|select|button)$/.test(field.localName))
      sealed.add(field);
    if ((isArea || sealed.has(field) || isText(field) || field instanceof HTMLInputElement && field.type === "file") && ![...typed].some(ref => ref.deref() === field))
      typed.add(new WeakRef(field));
  };
  const holdsTyped = node => sealed.has(node)
    || (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement ? node.value !== "" && node.value !== node.defaultValue : node.textContent.trim() !== "");
  const hasUnsent = () => {
    [...typed].filter(ref => ref.deref() === undefined).forEach(ref => typed.delete(ref));
    return [...typed].map(ref => ref.deref()).some(node => node?.isConnected === true && holdsTyped(node)) || isLate && elementsOf(document).some(node => (isText(node) || isEditable(node)) && holdsTyped(node));
  };
  const hear = event => {
    const [field, ...around] = event.composedPath();
    if (event.type === "input")
      changedAt = performance.now();
    noteTyped(event, field);
    if (field instanceof Element && isEditable(field))
      around.filter(node => node instanceof Element && isControl(node)).forEach(node => edited.add(node));
    if (state !== "Secret" && isText(field) && (isSecret(field) || /^\\d{1,6}$/.test(field.value) && hasRow(elementsOf(field.getRootNode()).filter(isText))))
      tell();
  };
  const press = event => {
    if (event.isTrusted && state !== "Secret" && (event.type === "pointerdown" || event.key === "Enter" || event.key === " "))
      watchAll(document);
  };
  const handlers = [["input", hear], ["change", hear], ["focusout", hear], ["pointerdown", press], ["keydown", press]];
  const listen = () => handlers.forEach(([name, handler]) => {
    removeEventListener(name, handler, true);
    addEventListener(name, handler, true);
  });
  listen();
  new MutationObserver(listen).observe(document, { childList: true });
  watchAll(document);
  globalThis.noldovaForms = () => {
    if (document !== page && state === "Clean")
      state = "Unknown";
    const found = state === "Secret" ? state : scan(document).state;
    if (found === "Secret")
      state = found;
    const now = state === "Clean" ? found : state;
    const isUnsent = document !== page || hasUnsent();
    const isLost = isUnsent && (now !== "Clean" || [...typed].map(ref => ref.deref()).some(node => node?.isConnected === true && !isText(node) && holdsTyped(node)));
    return { script, state: now, isUnsent, isLost };
  };
  globalThis.noldovaFormsSettled = async () => {
    const [load] = performance.getEntriesByType("navigation");
    const loadedAt = document.readyState === "loading" ? performance.now() : Math.max(load?.domContentLoadedEventStart ?? 0, load?.loadEventStart ?? 0);
    const left = Math.max(changedAt, loadedAt > 0 ? loadedAt : -Infinity) + (document.hidden ? ${Resources.webViewHiddenFormNoteTime} : ${Resources.webViewFormNoteTime}) - performance.now();
    if (left > 0)
      await new Promise(resolve => setTimeout(resolve, left));
    return {};
  };
})()`;
  public static readonly printWorld: string = "noldova.prints";
  public static readonly videoBindingParams: object = { [Resources.nameField]: Resources.videoBinding, [Resources.executionContextNameField]: Resources.printWorld };
  public static readonly printRefusedText: string = "The print dialog stays closed: an agent controls this page, the page is out of sight, or this frame is from another site and nobody has pressed anything in it.";
  public static readonly addressParameter: string = "address";
  public static readonly linkRefused: string = "A link was not opened: only well-formed http, https and mailto links without credentials open.";
  public static readonly nullCharacter: string = "\u0000";
  public static readonly windowsDrivePathPattern: RegExp = /^[A-Za-z]:[\\/]/u;
  public static readonly shownFileNotText: string = "the path isn't text without null characters.";
  public static readonly shownFileNotAbsolute: string = "the path isn't absolute; on Windows only a path on a drive, such as C:\\, is shown, never a network or device path.";
  public static readonly shownFileMissing: string = "no file can be read at the path.";
  public static readonly shownFileNotRegular: string = "the path isn't a regular file or a folder.";
  public static readonly shownFileLinkElsewhere: string = "a link in the path leads to a network or device path, which is never shown.";
  public static readonly shownFileUntrusted: string = "the request didn't come from one of the app's windows.";
  public static readonly openedFileNotAbsolute: string = "the path isn't absolute; on Windows only a path on a drive, such as C:\\, is opened, never a network or device path.";
  public static readonly openedFileNotRegular: string = "the path isn't a regular file; a folder, or a link to one, isn't opened.";
  public static readonly openedFileLinkElsewhere: string = "a link in the path leads to a network or device path, which is never opened.";
  public static readonly openedFileKindRefused: string = "only documents and text files open, such as .pdf, .docx, .txt or .md; any other file, a program or a script included, never opens.";
  public static readonly openedFileExecutable: string = "the file is marked executable, so it never opens.";
  public static readonly openedFileProgram: string = "the file holds a program or a script, so it never opens.";
  public static readonly openedFileChanged: string = "the file changed while it was checked, so it doesn't open; ask again once it is saved.";
  public static readonly posixAddonFile: string = "posix-process.node";
  public static readonly storesNoPermissionsFunction: "storesNoPermissions" = "storesNoPermissions";
  public static readonly programMarks: readonly string[] = ["2321", "4d5a", "7f454c46", "feedface", "cefaedfe", "feedfacf", "cffaedfe", "cafebabe", "bebafeca", "cafebabf", "bfbafeca"];
  public static readonly programMarkLength: number = 4;
  public static readonly openedFileFailed: string = "the system couldn't open the file.";
  public static readonly openedFileExtensions: ReadonlySet<string> = new Set([
    ".pdf", ".docx", ".xlsx", ".pptx", ".rtf", ".odt", ".ods", ".odp",
    ".txt", ".md", ".markdown", ".csv", ".tsv", ".json", ".log", ".yaml", ".yml", ".xml", ".toml"
  ]);
  public static readonly executableModeBits: number = 0o111;
  public static readonly extensionSeparator: string = ".";
  public static readonly streamSeparator: string = ":";
  public static readonly windowsPathSeparators: readonly string[] = ["\\", "/"];
  public static readonly posixPathSeparators: readonly string[] = ["/"];
  public static readonly currentFolderName: string = ".";
  public static readonly parentFolderName: string = "..";
  public static readonly followedLinkLimit: number = 40;
  public static readonly shellOwner: string = "desktop";
  public static readonly methodParameter: string = "method";
  public static readonly secretValueParameter: string = "value";
  public static readonly windowShellMethods: readonly string[] = [
    ShellMethods.modules.text,
    ShellMethods.switchesHandled.text,
    ShellMethods.commands.text,
    ShellMethods.runCommand.text,
    ShellMethods.agentControl.text,
    ShellMethods.notifications.text,
    ShellMethods.postNotification.text,
    ShellMethods.dismissNotification.text,
    ShellMethods.markNotificationsRead.text,
    ShellMethods.clearNotifications.text,
    ShellMethods.settings.text,
    ShellMethods.readSetting.text,
    ShellMethods.setSetting.text,
    ShellMethods.resetSetting.text,
    ShellMethods.recentCommands.text,
    ShellMethods.recordCommand.text,
    ShellMethods.programs.text,
    ShellMethods.discardFileGrants.text,
    ShellMethods.saveSecret.text,
    ShellMethods.removeSecret.text,
    ShellMethods.secretStatus.text,
    ShellMethods.restoreDatabase.text
  ];
  public static readonly deviceMethods: readonly string[] = [
    ShellMethods.settings.text,
    ShellMethods.readSetting.text,
    ShellMethods.setSetting.text,
    ShellMethods.resetSetting.text,
    ShellMethods.recentCommands.text,
    ShellMethods.recordCommand.text
  ];
  public static readonly deviceField: string = "device";
  public static readonly deviceRequestNeedsIdentity: string = "This device has no identity, so a request that belongs to it cannot be made.";
  public static readonly deviceRequestPayloadNotObject: string = "A request that belongs to this device must have a JSON object as its payload.";
  public static readonly methodNotText: string = "The method must be a qualified name such as notes.open.";
  public static readonly payloadNotJson: string = "The payload must be a JSON value.";
  public static readonly layoutNotObject: string = "The layout must be a JSON object.";
  public static readonly clientName: string = ShellClients.mainProcess;
  public static readonly handoffRole: string = "handoff";
  public static readonly runtimeRole: string = "runtime";
  public static readonly terminalHostRole: string = "terminal host";
  public static readonly updateClientName: string = "update";
  public static readonly moveAsideAction: string = "moveAside";
  public static readonly stopWorkAction: string = "stopWork";
  public static readonly waitAction: string = "wait";
  public static readonly retryAction: string = "retry";
  public static readonly endLeftoverAction: string = "endLeftover";
  public static readonly showFolderAction: string = "showFolder";
  public static readonly programFolderPattern: RegExp = /^.*[/\\]/u;
  public static readonly programSuffixPattern: RegExp = /\.(?:exe|appimage)$/iu;
  public static readonly nameSeparatorsPattern: RegExp = /[^\p{L}\p{N}]/gu;
  public static readonly cancelAction: string = "cancel";
  public static readonly kindField: string = "kind";
  public static readonly detailsField: string = "details";
  public static readonly updateVersionField: string = "version";
  public static readonly updateProgressField: string = "progress";
  public static readonly updateCheckedAtField: string = "checkedAt";
  public static readonly updateReasonField: string = "reason";
  public static readonly updateMustMoveField: string = "mustMove";
  public static readonly updateNextField: string = "next";
  public static readonly updateReadyKey: string = "ready";
  public static readonly updateFilesField: string = "files";
  public static readonly updateFileField: string = "file";
  public static readonly updateSha512Field: string = "sha512";
  public static readonly updateNotifiedField: string = "notified";
  public static readonly updateStateChannel: string = "desktop:updateState";
  public static readonly updateReadyFile: string = "update-ready.json";
  public static readonly updateConfigFile: string = "update-config.json";
  public static readonly updateCacheSuffix: string = "-updater-";
  public static readonly updateCheckLockFile: string = "update-check.lock";
  public static readonly updateLockRemovalBusy: string = "another running process was removing it the whole time";
  public static readonly updateChecksStateKey: string = "updateChecks";
  public static readonly updateFeedTimeout: number = 30_000;
  public static readonly lowestFetchStatus: number = 200;
  public static readonly highestFetchStatus: number = 599;
  public static readonly updateCheckAction: string = "Check";
  public static readonly updateRestartAction: string = "Restart";
  public static readonly handoffFolder: string = "handoff";
  public static readonly squirrelStagedEvent: string = "update-downloaded";
  public static readonly updateStageLimit: number = 120_000;
  public static readonly automaticUpdateChecks: string = "Automatic";
  public static readonly updateChecksAtStart: string = "AtStart";
  public static readonly onRequestUpdateChecks: string = "OnRequest";
  public static readonly updateCheckChoices: readonly string[] = [Resources.automaticUpdateChecks, Resources.updateChecksAtStart, Resources.onRequestUpdateChecks];
  public static readonly firstUpdateCheckDelay: number = 30_000;
  public static readonly updateCheckInterval: number = 600_000;
  public static readonly feedSourceOption: string = "source";
  public static readonly updateTargets: ReadonlyMap<string, readonly [string, string]> = new Map([
    ["win32", ["windows", "exe"]],
    ["darwin", ["macos", "zip"]],
    ["linux", ["linux", "AppImage"]]
  ]);
  public static readonly updateArchitectures: readonly string[] = ["x64", "arm64"];
  public static readonly debianPackageExtension: string = "deb";
  public static readonly packagedResourcesFolder: string = "resources";
  public static readonly packageTypeFile: string = "package-type";
  public static readonly debianPackageType: string = "deb";
  public static readonly debianPackageProgram: string = "/usr/bin/dpkg";
  public static readonly debianInstallerProgram: string = "/usr/bin/pkexec";
  public static readonly debianUpdateInstallerFile: string = "linux-update-install";
  public static readonly debianUpdateArgumentsRefusedCode: number = 64;
  public static readonly debianUpdateChangedCode: number = 65;
  public static readonly rootUserId: number = 0;
  public static readonly writableByOthersMode: number = 0o022;
  public static readonly feedSourceMissing: string = "The update feed's provider needs the feed's source in its options.";
  public static readonly feedExecutorUnexpected: string = "The update feed's provider needs electron-updater's HTTP executor in its runtime options.";
  public static readonly feedExecutorOption: string = "executor";
  public static readonly customProvider: "custom" = "custom";
  public static readonly updateAssetOrigins: readonly string[] = ["https://release-assets.githubusercontent.com", "https://objects.githubusercontent.com"];
  public static readonly updateSentHeaders: readonly string[] = ["accept", "range", "cache-control"];
  public static readonly userAgentHeader: string = "User-Agent";
  public static readonly dailyCheckToken: string = "daily";
  public static readonly dailyCheckFile: string = "last-daily-update-check";
  public static readonly localFeedHosts: readonly string[] = ["127.0.0.1", "localhost", "[::1]"];
  public static readonly invalidAddress: string = "an invalid address";
  public static readonly downloadProgressEvent: "download-progress" = "download-progress";
  public static readonly pendingUpdateFolder: string = "pending";
  public static readonly heldUpdateFolder: string = "ready";
  public static readonly loopbackAddress: string = "127.0.0.1";
  public static readonly listeningEvent: string = "listening";
  public static readonly authorizationHeader: string = "Authorization";
  public static readonly bearerPrefix: string = "Bearer ";
  public static readonly cacheControlHeader: string = "Cache-Control";
  public static readonly noCache: string = "no-cache";
  public static readonly jsonContentType: string = "application/json";
  public static readonly zipContentType: string = "application/zip";
  public static readonly zipExtension: string = ".zip";
  public static readonly squirrelFeedSecretLength: number = 32;
  public static readonly updaterCacheFolderField: string = "updaterCacheDirName";
  public static readonly productFileNameDroppedPattern: RegExp = /^[^A-Za-z0-9]+|[^A-Za-z0-9._-]/g;
  public static readonly releaseVersionPattern: RegExp = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u;
  public static readonly updateVersionPattern: RegExp = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-internal\.(0|[1-9]\d{0,8}))?$/u;
  public static readonly sha512Algorithm: string = "sha512";
  public static readonly base64Encoding: "base64" = "base64";
  public static readonly utf16Encoding: "utf16le" = "utf16le";
  public static readonly latin1Encoding: "latin1" = "latin1";
  public static readonly lineBreak: string = "\n";
  public static readonly updateInfoInvalid: string = "The release's information is invalid.";
  public static readonly updateDownloadMismatch: string = "The download doesn't match the release.";
  public static readonly updateDownloadInterrupted: string = "The download was interrupted.";
  public static readonly updateNotSigned: string = "The update isn't signed by the publisher.";
  public static readonly updateFailedUnexpectedly: string = "The update stopped on an unexpected error.";
  public static readonly updateFileChanged: string = "the downloaded file has changed or is gone";
  public static readonly updateFileElsewhere: string = "its file is not the package in the updater's cache";
  public static readonly updateChangedBeforeHandoff: string = "The downloaded update has changed since it was checked, so it wasn't installed.";
  public static readonly updateNotStaged: string = "macOS couldn't prepare the update for installing.";
  public static readonly shipItNotFound: string = "macOS prepared the update, but nothing is waiting to install it.";
  public static readonly updateNotStagedInTime: string = "macOS didn't prepare the update for installing within 2 minutes.";
  public static readonly updateNotAuthorized: string = "The update wasn't installed, because macOS didn't get an administrator's password. Choose Restart to update to try again.";
  public static readonly updateNeedsAdministratorTitle: string = "You may need an administrator's password";
  public static readonly continueButton: string = "Continue";
  public static readonly cancelButton: string = "Cancel";
  public static readonly osStatusErrorDomain: string = "NSOSStatusErrorDomain";
  public static readonly errorDomainField: "domain" = "domain";
  public static readonly authorizationRefusals: readonly number[] = [-60006, -60005];
  public static readonly updateFeedRedirected: string = "The update feed redirected to an address with another protocol.";
  public static readonly updateCheckerUnknown: string = "The main process could not identify its own process, so it cannot check for updates.";
  public static readonly restartToUpdateTitle: string = "Restart to update";
  public static readonly restartToUpdateMember: string = "restartToUpdate";
  public static readonly openAboutMember: string = "openAbout";
  public static readonly updateInfoInvalidCodes: readonly string[] = [
    "ERR_UPDATER_INVALID_VERSION", "ERR_UPDATER_INVALID_UPDATE_INFO", "ERR_UPDATER_NO_FILES_PROVIDED", "ERR_UPDATER_NO_CHECKSUM", "ERR_UPDATER_ZIP_FILE_NOT_FOUND"
  ];
  public static readonly updateDownloadMismatchCodes: readonly string[] = ["ERR_CHECKSUM_MISMATCH"];
  public static readonly updateNotSignedCodes: readonly string[] = ["ERR_UPDATER_INVALID_SIGNATURE"];
  public static readonly dataDirectoryArgument: string = "--data-dir=";
  public static readonly userDataArgument: string = "--user-data-dir=";
  public static readonly userDataPath: "userData" = "userData";
  public static readonly downloadsPath: "downloads" = "downloads";
  public static readonly runAsNodeVariable: string = "ELECTRON_RUN_AS_NODE";
  public static readonly runAsNodeValue: string = "1";
  public static readonly desktopToolsEntrySegments: readonly string[] = ["node_modules", "@noldova", "desktop.cli", "services", "cli-entry.js"];
  public static readonly inheritedStdio: "inherit" = "inherit";
  public static readonly signalExitBase: number = 128;
  public static readonly workWaitInterval: number = 2000;
  public static readonly stableConnectionPeriod: number = 30000;
  public static readonly reconnectionDelays: readonly number[] = [0, 1000, 2000, 4000, 8000];
  public static readonly endedByRuntime: string = "the runtime ended it.";
  public static readonly connectionEndedByRuntime: string = "The runtime ended its connection to the main process, so the main process connects again.";
  public static readonly deviceDirectoryArgument: string = "--device-dir=";
  public static readonly switchPrefix: string = "-";
  public static readonly handoverArguments: readonly string[] = [Resources.dataDirectoryArgument, Resources.userDataArgument, Resources.deviceDirectoryArgument];
  public static readonly windowsPlatform: string = "win32";
  public static readonly deviceFileName: string = "device.json";
  public static readonly deviceIdField: string = "id";
  public static readonly createOnlyFlag: string = "wx";
  public static readonly readWriteFlag: string = "r+";
  public static readonly readOnlyFlag: string = "r";
  public static readonly textEncoding: BufferEncoding = "utf8";
  public static readonly appearanceFile: string = "appearance.json";
  public static readonly deviceStateFile: string = "device-state.json";
  public static readonly keptTextsFile: string = "kept-texts.json";
  public static readonly privateFileMode: number = 0o600;
  public static readonly textsField: string = "texts";
  public static readonly windowField: string = "window";
  public static readonly isKeptField: string = "isKept";
  public static readonly isSavingField: string = "isSaving";
  public static readonly keptTextCountLimit: number = 100;
  public static readonly keptTextShownLimit: number = 5;
  public static readonly tooManyKeptTexts: string = "A module's unsaved texts were not kept on the device, since too many are kept there already.";
  public static readonly keptTextsUnreadable: string = "The file with the unsaved texts kept on the device is damaged, so it counts as empty.";
  public static readonly windowStateFile: string = "window-state.json";
  public static readonly windowListFile: string = "window-list.json";
  public static readonly launcherEntriesFile: string = "launcher-entries.json";
  public static readonly elevatedFolderSuffix: string = "-elevated";
  public static readonly elevatedFilePrefix: string = "elevated-";
  public static readonly windowsField: string = "windows";
  public static readonly trayCloseHintKey: string = "trayCloseHintShown";
  public static readonly trayIconStateKey: string = "trayIcon";
  public static readonly notificationsAllowedKey: string = "notificationsAllowed";
  public static readonly notificationSentKey: string = "notificationSent";
  public static readonly keyringStateKey: string = "keyring";
  public static readonly fileNameParameter: string = "fileName";
  public static readonly executablePathParameter: string = "executablePath";
  public static readonly temporarySuffix: string = ".tmp";
  public static readonly appearanceLimit: number = 4096;
  public static readonly deviceFileReadLimit: number = 3;
  public static readonly deviceFileReadDelay: number = 50;
  public static readonly appearanceTooLarge: string = "The appearance preferences are larger than 4096 characters.";
  public static readonly keepAppearanceChannel: string = "desktop:keepAppearance";
  public static readonly readSpellingChannel: string = "desktop:readSpelling";
  public static readonly spellingChannel: string = "desktop:spelling";
  public static readonly fieldMenuChannel: string = "desktop:fieldMenu";
  public static readonly replaceMisspellingChannel: string = "desktop:replaceMisspelling";
  public static readonly addToDictionaryChannel: string = "desktop:addToDictionary";
  public static readonly dictionaryFolderSegments: readonly string[] = ["assets", "dictionaries"];
  public static readonly dictionariesFile: string = "dictionaries.json";
  public static readonly dictionariesFolder: string = "Dictionaries";
  public static readonly dictionariesField: string = "dictionaries";
  public static readonly languageField: string = "language";
  public static readonly fileField: string = "file";
  public static readonly languagesField: string = "languages";
  public static readonly fallbackField: string = "fallback";
  public static readonly isKeyboardField: string = "isKeyboard";
  public static readonly wordField: string = "word";
  public static readonly suggestionsField: string = "suggestions";
  public static readonly contextMenuKey: string = "ContextMenu";
  public static readonly menuFunctionKey: string = "F10";
  public static readonly secondaryMouseButton: string = "right";
  public static readonly controlModifiers: readonly string[] = ["control", "ctrl"];
  public static readonly keyboardMenuSource: string = "keyboard";
  public static readonly mouseMenuSource: string = "mouse";
  public static readonly passwordControl: string = "input-password";
  public static readonly maskedTextPattern: RegExp = /^[\u2022\u25E6\u25A0]+$/u;
  public static readonly mouseDownType: IWebViewMouseEvent["type"] = "mouseDown";
  public static readonly spellingTextLimit: number = 100;
  public static readonly languageTagPattern: RegExp = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$/;
  public static readonly languageVariable: string = "LANGUAGE";
  public static readonly unnamedLanguage: string = "en_US";
  public static readonly earlierLanguageVariable: string = "NOLDOVA_DESKTOP_EARLIER_LANGUAGE";
  public static readonly dictionaryFilePattern: RegExp = /^[A-Za-z0-9-]+\.bdic$/;
  public static readonly dictionaryWordPattern: RegExp = /^\S{1,100}$/u;
  public static readonly urlSeparator: string = "/";
  public static readonly listSeparator: string = ", ";
  public static readonly bytesPerMegabyte: number = 1_000_000;
  public static readonly megabytesLocale: string = "en-US";
  public static readonly spellingInvalid: string = "The spelling preferences must be whether to check and a list of language tags.";
  public static readonly uuidPattern: RegExp = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  public static readonly hashPrefix: string = "#";
  public static readonly queryPrefix: string = "?";
  public static readonly macPlatform: string = "darwin";
  public static readonly macWindowRestorationDefaults: Readonly<Record<string, boolean>> = { ApplePersistenceIgnoreState: true };
  public static readonly linuxPlatform: string = "linux";
  public static readonly secretServiceName: string = "org.freedesktop.secrets";
  public static readonly keyringBusNames: ReadonlyMap<string, string> = new Map([
    ["gnome_libsecret", Resources.secretServiceName], ["kwallet", "org.kde.kwalletd"], ["kwallet5", "org.kde.kwalletd5"], ["kwallet6", "org.kde.kwalletd6"]
  ]);
  public static readonly passwordStoreSwitch: string = "password-store";
  public static readonly noPasswordStore: string = "basic";
  public static readonly storageProbeText: string = "probe";
  public static readonly fixedKeyMark: string = "v10";
  public static readonly secretKeyFile: string = "Local State";
  public static readonly secretKeySection: string = "os_crypt";
  public static readonly secretKeyField: string = "encrypted_key";
  public static readonly secretKeyCheckInterval: number = 250;
  public static readonly secretKeyChecks: number = 120;
  public static readonly secretKeyUnwritten: string =
    "Windows' key for this app's secrets wasn't written to the profile in 30 seconds, so the secret was not saved.";
  public static readonly relaunchPlatforms: readonly string[] = [Resources.linuxPlatform, Resources.macPlatform, Resources.windowsPlatform];
  public static readonly appImageVariables: readonly string[] = ["APPIMAGE", "APPDIR", "ARGV0", "OWD"];
  public static readonly appImageFolderVariable: string = "APPDIR";
  public static readonly appImageWorkingFolderVariable: string = "OWD";
  public static readonly standardDescriptors: readonly number[] = [0, 1, 2];
  public static readonly enableLoggingVariable: string = "ELECTRON_ENABLE_LOGGING";
  public static readonly noConsoleVariable: string = "ELECTRON_NO_ATTACH_CONSOLE";
  public static readonly noConsoleValue: string = "1";
  public static readonly terminalArguments: readonly string[] = ["--enable-logging", "--remote-debugging-port", "--remote-debugging-pipe"];
  public static readonly appRunPathVariables: readonly (readonly [string, readonly string[], readonly string[]])[] = [
    ["PATH", [String.empty, "/usr/sbin"], []],
    ["XDG_DATA_DIRS", ["/usr/share/"], ["/usr/share/gnome", "/usr/local/share/", "/usr/share/"]],
    ["LD_LIBRARY_PATH", ["/usr/lib"], []],
    ["GSETTINGS_SCHEMA_DIR", ["/usr/share/glib-2.0/schemas"], []]
  ];
  public static readonly pathListSeparator: string = ":";
  public static readonly restartShell: string = "/bin/bash";
  public static readonly restartWaitLimit: number = 60000;
  public static readonly processStatusFolder: string = "/proc";
  public static readonly processStatusFile: string = "stat";
  public static readonly processStatusNameEnd: string = ") ";
  public static readonly processStatusSeparator: string = " ";
  public static readonly processStartTimeField: number = 19;
  public static readonly restartShellArguments: readonly string[] = [
    "--noprofile",
    "--norc",
    "-p",
    "-c",
    [
      "set -f",
      "holder=$1 started=$2 limit=$3 image=$4",
      "shift 4",
      "SECONDS=0",
      "while { read -r stat < \"/proc/$holder/stat\"; } 2>/dev/null; do",
      "  fields=(${stat##*\") \"})",
      "  [[ ${fields[0]} != Z && ( -z $started || ${fields[19]} == \"$started\" ) ]] || break",
      "  if (( SECONDS * 1000 >= limit )); then echo \"The process $holder had not ended after $limit ms, so $image starts anyway.\" >&2; break; fi",
      "  sleep 0.1",
      "done",
      "cd / || exit 1",
      "if [[ ! -x $image ]]; then echo \"$image cannot be started after the update.\" >&2; exit 1; fi",
      "exec -- \"$image\" \"$@\" < /dev/null > /dev/null 2>&1"
    ].join("\n")
  ];
  public static readonly restartVersionField: string = "version";
  public static readonly restartArgumentsField: string = "arguments";
  public static readonly restartWrittenField: string = "written";
  public static readonly restartArgumentsLimit: number = 600000;
  public static readonly permissionBits: number = 0o7777;
  public static readonly appImagePartPattern: RegExp = /^\.(.+)\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.part$/;
  public static readonly readFlag: string = "r";
  public static readonly launchControl: string = "/bin/launchctl";
  public static readonly launchControlList: string = "list";
  public static readonly launchControlRemove: string = "remove";
  public static readonly launchControlPrint: string = "print";
  public static readonly launchControlMissingServiceCode: number = 113;
  public static readonly launchPrintProcessPattern: RegExp = /^\s*pid = (\d+)\s*$/m;
  public static readonly launchListSeparator: string = "\t";
  public static readonly launchListProcessColumn: number = 0;
  public static readonly launchListLabelColumn: number = 2;
  public static readonly installerArguments: readonly string[] = ["--updated", "/S", "--force-run"];
  public static readonly mainProcessFileSuffix: string = ".desktop";
  public static readonly enableFeaturesSwitch: string = "enable-features";
  public static readonly disableFeaturesSwitch: string = "disable-features";
  public static readonly secretPortalFeature: string = "DbusSecretPortal";
  public static readonly failureReportsFeature: string = "NetworkErrorLogging";
  public static readonly localNameFeature: string = "WebRtcHideLocalIpsWithMdns";
  public static readonly hostRulesSwitch: string = "host-resolver-rules";
  public static readonly callNameRules: string = "MAP ????????-????-4???-????-????????????.local ~NOTFOUND,MAP ????????-????-4???-????-????????????.local. ~NOTFOUND";
  public static readonly noSandboxSwitch: string = "no-sandbox";
  public static readonly openSitesSwitch: string = "open-sites-without-sandbox";
  public static readonly ozonePlatformSwitch: string = "ozone-platform";
  public static readonly waylandPlatform: string = "wayland";
  public static readonly splitCacheFeature: string = "SplitCacheByNetworkIsolationKey";
  public static readonly looseCacheMatchFeature: string = "HttpCacheNoVarySearch";
  public static readonly signInFeature: string = "FedCm";
  public static readonly featureDetailPattern: RegExp = /^\*|[<:].*$/gu;
  public static readonly cacheSizeSwitch: string = "disk-cache-size";
  public static readonly touchControlsSwitch: string = "top-chrome-touch-ui";
  public static readonly noTouchControls: string = "disabled";
  public static readonly partitionConnectionsFeature: string = "PartitionConnectionsByNetworkIsolationKey";
  public static readonly disableBlinkFeaturesSwitch: string = "disable-blink-features";
  public static readonly absentPageFeatures: string = "WebBluetooth,SharedWorker,FileSystemAccessLocal";
  public static readonly windowsIcon: string = "icon-dark.ico";
  public static readonly windowIcon: string = "icon-dark-512.png";
  public static readonly lightWindowsIcon: string = "icon-light.ico";
  public static readonly lightWindowIcon: string = "icon-light-512.png";
  public static readonly lightIconSuffix: string = "-light";
  public static readonly dockIcon: string = "icon-dock-512.png";
  public static readonly trayFolder: string = "tray";
  public static readonly trayIconPrefix: string = "tray-";
  public static readonly trayWindowsExtension: string = ".ico";
  public static readonly trayMacSuffix: string = "Template.png";
  public static readonly trayLinuxExtension: string = ".png";
  public static readonly trayWaitingRows: number = 5;
  public static readonly trayNotificationRows: number = 3;
  public static readonly trayWorkItem: string = "work";
  public static readonly trayNotificationsItem: string = "notifications";
  public static readonly trayEntriesItem: string = "entries";
  public static readonly trayAgentsItem: string = "agents";
  public static readonly trayOpenItem: string = "open";
  public static readonly trayNewWindowItem: string = "newWindow";
  public static readonly newWindowTrayLabel: string = "New window";
  public static readonly trayDoNotDisturbItem: string = "doNotDisturb";
  public static readonly trayQuitItem: string = "quit";
  public static readonly defaultTrayItems: readonly ProductTrayItem[] = [
    { item: Resources.trayWorkItem }, { item: Resources.trayNotificationsItem }, { separator: true }, { item: Resources.trayEntriesItem }, { separator: true }, { item: Resources.trayAgentsItem }, { item: Resources.trayOpenItem },
    { item: Resources.trayDoNotDisturbItem }, { separator: true }, { item: Resources.trayQuitItem }
  ].map(t => ProductTrayItem.fromJson(t));
  public static readonly trayLabelLimit: number = 60;
  public static readonly trayEllipsis: string = "…";
  public static readonly turnOnDoNotDisturbLabel: string = "Turn on Do not disturb";
  public static readonly turnOffDoNotDisturbLabel: string = "Turn off Do not disturb";
  public static readonly stopAgentsLabel: string = "Stop agents";
  public static readonly resumeAgentsLabel: string = "Resume agents";
  public static readonly agentsStoppedTitle: string = "Agents are stopped";
  public static readonly stopSourceTray: string = "Stop agents in the tray";
  public static readonly stopSourceCommand: string = "a command in the app";
  public static readonly heldKeyMilliseconds: number = 1_200;
  public static readonly stopKeyRefusedTitle: string = "The stop key works only in the app";
  public static readonly preloadFileName: string = "preload.cjs";
  public static readonly preloadArgument: string = "--desktop-preload=";
  public static readonly bridgeName: string = "desktop";
  public static readonly preloadChannels: IPreloadChannels = {
    addToDictionary: Resources.addToDictionaryChannel,
    appShortcuts: Resources.appShortcutsChannel,
    appearance: Resources.appearanceChannel,
    cancelRequest: Resources.cancelRequestChannel,
    chooseFilePath: Resources.chooseFilePathChannel,
    chooseFiles: Resources.chooseFilesChannel,
    chooseFolder: Resources.chooseFolderChannel,
    closeAnswer: Resources.closeAnswerChannel,
    closeHold: Resources.closeHoldChannel,
    setUnsavedText: Resources.setUnsavedTextChannel,
    keepTexts: Resources.keepTextsChannel,
    readKeptTexts: Resources.readKeptTextsChannel,
    forgetKeptText: Resources.forgetKeptTextChannel,
    closeRequest: Resources.closeRequestChannel,
    browserLinksWaiting: Resources.browserLinksWaitingChannel,
    commandWaiting: Resources.commandWaitingChannel,
    copyDetails: Resources.copyDetailsChannel,
    copyImage: Resources.copyImageChannel,
    copyText: Resources.copyTextChannel,
    edit: Resources.editChannel,
    fieldMenu: Resources.fieldMenuChannel,
    fileDialogOpened: Resources.fileDialogOpenedChannel,
    fileOriginStorage: Resources.fileOriginStorageChannel,
    windowStorageKept: Resources.windowStorageKeptChannel,
    fullScreen: Resources.fullScreenChannel,
    grantFiles: Resources.grantFilesChannel,
    installCommand: Resources.installCommandChannel,
    keepAppearance: Resources.keepAppearanceChannel,
    maximized: Resources.maximizedChannel,
    inFront: Resources.inFrontChannel,
    menuBar: Resources.menuBarChannel,
    menuCommand: Resources.menuCommandChannel,
    moduleLog: Resources.moduleLogChannel,
    openFile: Resources.openFileChannel,
    openLink: Resources.openLinkChannel,
    openLogFolder: Resources.openLogFolderChannel,
    openBackupsFolder: Resources.openBackupsFolderChannel,
    openLicenses: Resources.openLicensesChannel,
    page: Resources.pageChannel,
    quitAnswer: Resources.quitAnswerChannel,
    holdInput: Resources.holdInputChannel,
    quitQuestion: Resources.quitQuestionChannel,
    quitShown: Resources.quitShownChannel,
    readBuild: Resources.readBuildChannel,
    readFullScreen: Resources.readFullScreenChannel,
    readLayout: Resources.readLayoutChannel,
    readMaximized: Resources.readMaximizedChannel,
    readInFront: Resources.readInFrontChannel,
    readSpelling: Resources.readSpellingChannel,
    readStartup: Resources.readStartupChannel,
    readTrayAvailable: Resources.readTrayAvailableChannel,
    readNotificationsBlocked: Resources.readNotificationsBlockedChannel,
    notificationsBlocked: Resources.notificationsBlockedChannel,
    openNotificationSettings: Resources.openNotificationSettingsChannel,
    readUpdate: Resources.readUpdateChannel,
    ready: Resources.readyChannel,
    replaceMisspelling: Resources.replaceMisspellingChannel,
    request: Resources.requestChannel,
    runtimeEvent: Resources.runtimeEventChannel,
    saveFile: Resources.saveFileChannel,
    showInFolder: Resources.showInFolderChannel,
    spelling: Resources.spellingChannel,
    startupAction: Resources.startupActionChannel,
    startupPhase: Resources.startupPhaseChannel,
    startupState: Resources.startupStateChannel,
    browserDefaults: Resources.browserDefaultsChannel,
    chooseBrowserFile: Resources.chooseBrowserFileChannel,
    takeBrowserLinks: Resources.takeBrowserLinksChannel,
    readOtherWindows: Resources.readOtherWindowsChannel,
    otherWindows: Resources.otherWindowsChannel,
    moveWindow: Resources.moveWindowChannel,
    dragTabs: Resources.dragTabsChannel,
    moveTabs: Resources.moveTabsChannel,
    tabsOver: Resources.tabsOverChannel,
    tabsArrived: Resources.tabsArrivedChannel,
    tabsArrivedClaim: Resources.tabsArrivedClaimChannel,
    tabsArrivedAnswer: Resources.tabsArrivedAnswerChannel,
    takeCommand: Resources.takeCommandChannel,
    takeOpenPath: Resources.takeOpenPathChannel,
    trayAvailable: Resources.trayAvailableChannel,
    updateAction: Resources.updateActionChannel,
    updateFailure: Resources.updateFailureChannel,
    updateSaveAnswer: Resources.updateSaveAnswerChannel,
    updateSaveRequest: Resources.updateSaveRequestChannel,
    takeSwitchTurn: Resources.takeSwitchTurnChannel,
    startTurnOff: Resources.startTurnOffChannel,
    saveModules: Resources.saveModulesChannel,
    commitSwitch: Resources.commitSwitchChannel,
    endSwitchTurn: Resources.endSwitchTurnChannel,
    applySwitch: Resources.applySwitchChannel,
    noteSwitchApplied: Resources.noteSwitchAppliedChannel,
    readInputHold: Resources.readInputHoldChannel,
    noteLateText: Resources.noteLateTextChannel,
    showTurnOff: Resources.showTurnOffChannel,
    updateState: Resources.updateStateChannel,
    webViewAct: Resources.webViewActChannel,
    developerToolsClose: Resources.developerToolsCloseChannel,
    webViewPaste: Resources.webViewPasteChannel,
    developerToolsLook: Resources.developerToolsLookChannel,
    developerToolsPlace: Resources.developerToolsPlaceChannel,
    developerToolsPart: Resources.developerToolsPartChannel,
    developerToolsPicture: Resources.developerToolsPictureChannel,
    developerToolsShare: Resources.developerToolsShareChannel,
    layerPlace: Resources.layerPlaceChannel,
    microphonePlace: Resources.microphonePlaceChannel,
    microphoneStop: Resources.microphoneStopChannel,
    readMicrophone: Resources.readMicrophoneChannel,
    microphoneState: Resources.microphoneStateChannel,
    microphoneLevel: Resources.microphoneLevelChannel,
    coveredAreas: Resources.coveredAreasChannel,
    developerToolsOpen: Resources.developerToolsOpenChannel,
    webViewAttach: Resources.webViewAttachChannel,
    webViewClose: Resources.webViewCloseChannel,
    webViewPageCheck: Resources.webViewPageCheckChannel,
    webViewSleep: Resources.webViewSleepChannel,
    webViewMoveLosses: Resources.webViewMoveLossesChannel,
    activeDownloads: Resources.activeDownloadsChannel,
    webViewPanes: Resources.webViewPanesChannel,
    webViewBox: Resources.webViewBoxChannel,
    webViewDismissal: Resources.webViewDismissalChannel,
    webViewLink: Resources.webViewLinkChannel,
    webViewShown: Resources.webViewShownChannel,
    webViewSelected: Resources.webViewSelectedChannel,
    webViewDownloadAct: Resources.webViewDownloadActChannel,
    webViewDownloads: Resources.webViewDownloadsChannel,
    webViewDownloadsSet: Resources.webViewDownloadsSetChannel,
    webViewPermissionAnswer: Resources.webViewPermissionAnswerChannel,
    webViewSecurityKeyAnswer: Resources.webViewSecurityKeyAnswerChannel,
    webViewPermissions: Resources.webViewPermissionsChannel,
    webViewPermissionSet: Resources.webViewPermissionSetChannel,
    webViewPermissionsClear: Resources.webViewPermissionsClearChannel,
    webViewAppLinkAnswer: Resources.webViewAppLinkAnswerChannel,
    webViewMute: Resources.webViewMuteChannel,
    webViewUntrustedOpen: Resources.webViewUntrustedOpenChannel,
    webViewSignInAnswer: Resources.webViewSignInAnswerChannel,
    webViewKeep: Resources.webViewKeepChannel,
    webViewExpect: Resources.webViewExpectChannel,
    webViewEvent: Resources.webViewEventChannel,
    webViewFind: Resources.webViewFindChannel,
    webViewFocusRelease: Resources.webViewFocusReleaseChannel,
    webViewMenuAct: Resources.webViewMenuActChannel,
    webViewMenuLeave: Resources.webViewMenuLeaveChannel,
    webViewPress: Resources.webViewPressChannel,
    webViewInput: Resources.webViewInputChannel,
    historyPress: Resources.historyPressChannel,
    webViewNavigate: Resources.webViewNavigateChannel,
    webViewOpen: Resources.webViewOpenChannel,
    webViewShortcut: Resources.webViewShortcutChannel,
    webViewShortcutAnswer: Resources.webViewShortcutAnswerChannel,
    webViewShortcuts: Resources.webViewShortcutsChannel,
    webViewZoom: Resources.webViewZoomChannel,
    windowAction: Resources.windowActionChannel,
    windowError: Resources.windowErrorChannel,
    writeLayout: Resources.writeLayoutChannel
  };
  public static readonly repositoryRootSegments: readonly string[] = ["..", "..", ".."];
  public static readonly developmentPackageSegments: readonly string[] = ["_build", "development-package"];
  public static readonly windowIndexSegments: readonly string[] = ["_build", "window", "browser", "index.html"];
  public static readonly platformParameter: string = "platform";
  public static readonly windowIndexParameter: string = "windowIndexPath";
  public static readonly preloadParameter: string = "preloadPath";
  public static readonly hiddenTitleBarStyle: "hidden" = "hidden";
  public static readonly acrylicFirstBuild: number = 22621;
  public static readonly windowsBuildIndex: number = 2;
  public static readonly versionSeparator: string = ".";
  public static readonly sessionTypeVariable: string = "XDG_SESSION_TYPE";
  public static readonly waylandSession: string = "wayland";
  public static readonly acrylicMaterial: "acrylic" = "acrylic";
  public static readonly noMaterial: "none" = "none";
  public static readonly windowVibrancy: "hud" = "hud";
  public static readonly keptVibrancyState: "active" = "active";
  public static readonly clearBackground: string = "#00000000";
  public static readonly denyWindowOpen: "deny" = "deny";
  public static readonly allowWindowOpen: "allow" = "allow";
  public static readonly layerName: string = "desktop-menus";
  public static readonly layerPressWorld: number = 1995;
  public static readonly layerWatchScript: string = `globalThis.layerPresses ??= (() => {
    const heard = [];
    const asked = [];
    const down = new Set();
    let starting = null;
    const buttonBits = [1, 4, 2];
    const life = 5000;
    const isEmpty = t => t === document.documentElement || t === document.body || t.parentNode === document.body && t.localName === "div";
    const isSame = (t, u) => t.button === u.button && (u.count === null || t.count === u.count) && Math.max(Math.abs(t.x - u.x), Math.abs(t.y - u.y)) <= 1;
    const refuse = ask => ask.resolve({ isEmpty: false, modifiers: [] });
    const pair = () => {
      while (asked.length > 0 && heard.length > 0 && heard[0].isDone) {
        const press = heard.shift();
        const same = asked.filter(t => isSame(t, press));
        if (same.length > 1)
          same.forEach(refuse);
        for (const ask of asked.splice(0, asked.indexOf(same[0]) + 1))
          ask.resolve({ isEmpty: ask === same[0] && press.isEmpty, modifiers: press.modifiers });
      }
    };
    const keep = (list, entry) => {
      list.push(entry);
      setTimeout(() => {
        const at = list.indexOf(entry);
        if (at >= 0)
          list.splice(at, 1);
        pair();
      }, life);
    };
    const end = press => {
      if (!press.isDone) {
        Object.assign(press, { isDone: true, isEmpty: false });
        pair();
      }
    };
    const start = event => {
      if (!event.isTrusted || event.pointerType === "touch" || !(event.buttons & buttonBits[event.button]))
        return;
      const press = { x: event.clientX, y: event.clientY, button: event.button, count: null, isEmpty: isEmpty(event.target), modifiers: [], isDone: false };
      starting = press;
      down.add(event.button);
      keep(heard, press);
      setTimeout(() => end(press), 0);
    };
    const release = event => {
      if (!event.isTrusted || event.pointerType === "touch" || event.buttons & buttonBits[event.button])
        return;
      for (const button of event.type === "pointercancel" ? [0, 1, 2] : [event.button]) {
        const lost = down.delete(button) ? -1 : asked.findIndex(t => t.button === button);
        if (lost >= 0)
          asked.splice(lost, 1).forEach(refuse);
      }
    };
    addEventListener("pointerdown", start, true);
    addEventListener("pointermove", start, true);
    for (const type of ["pointermove", "pointerup", "pointercancel"])
      addEventListener(type, release, true);
    addEventListener("mousedown", event => {
      const press = starting;
      if (!event.isTrusted || press === null || press.isDone || press.button !== event.button)
        return;
      const modifiers = [event.shiftKey && "shift", event.ctrlKey && "control", event.altKey && "alt", event.metaKey && "meta"].filter(t => t);
      Object.assign(press, { count: event.detail, isEmpty: press.isEmpty && isEmpty(event.target), modifiers, isDone: true });
      pair();
    }, true);
    return {
      askAsync: ask => new Promise(resolve => {
        keep(asked, { ...ask, resolve });
        pair();
      }),
      forget: () => {
        for (const press of heard)
          press.isEmpty = false;
        asked.forEach(refuse);
      }
    };
  })(); true;`;
  public static readonly layerForgetScript: string = "globalThis.layerPresses?.forget(); true;";
  public static readonly layerPreferences: Readonly<WebPreferences> = {
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    nodeIntegrationInWorker: false,
    webviewTag: false,
    webSecurity: true,
    navigateOnDragDrop: false
  };
  public static readonly popUpPreferences: Readonly<WebPreferences> = {
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    nodeIntegrationInWorker: false,
    webviewTag: false,
    devTools: false,
    spellcheck: false,
    webSecurity: true,
    allowRunningInsecureContent: false,
    navigateOnDragDrop: false,
    safeDialogs: true,
    experimentalFeatures: false,
    autoplayPolicy: Resources.webViewAutoplayPolicy
  };
  public static readonly popUpAddressLimit: number = 1_000;
  public static readonly popUpAddressTextLimit: number = 256 * 1024;
  public static readonly popUpEventTextLimit: number = 64 * 1024;
  public static readonly windowOpenEvent: string = "Page.windowOpen";
  public static readonly ownNavigationEvents: readonly string[] = [...Resources.navigationStartEvents, Resources.frameNavigatedEvent, "Page.navigatedWithinDocument"];
  public static readonly urlField: string = "url";
  public static readonly addressEndPattern: RegExp = /[\s"'`<>(){}[\]|\\,;:?#&]/u;
  public static readonly addressPathPattern: RegExp = /https?:\/\/[^\s/?#"'`<>\\]+[/?#]/iu;
  public static readonly addressStartPattern: RegExp = /https?:\/\//gu;
  public static readonly addressPattern: RegExp = /https?:\/\/[^\s"'`<>\\]+/giu;
  public static readonly addressDetailPattern: RegExp = /[?#]/u;
  public static readonly popUpWidth: number = 500;
  public static readonly popUpHeight: number = 640;
  public static readonly popUpMinimumSize: number = 320;
  public static readonly popUpMaximumWidth: number = 1200;
  public static readonly popUpMaximumHeight: number = 900;
  public static readonly popUpUnknownOrigin: string = "Unknown site";
  public static readonly trafficLightPosition: Readonly<{ x: number; y: number }> = { x: 12, y: 9 };
  public static readonly trafficLightHeight: number = 14;
  public static readonly willNavigateEvent: "will-navigate" = "will-navigate";
  public static readonly willRedirectEvent: "will-redirect" = "will-redirect";
  public static readonly willAttachWebviewEvent: "will-attach-webview" = "will-attach-webview";
  public static readonly didAttachWebviewEvent: "did-attach-webview" = "did-attach-webview";
  public static readonly webContentsCreatedEvent: "web-contents-created" = "web-contents-created";
  public static readonly selectBluetoothDeviceEvent: "select-bluetooth-device" = "select-bluetooth-device";
  public static readonly webViewContentsType: "webview" = "webview";
  public static readonly destroyedEvent: "destroyed" = "destroyed";
  public static readonly closeEvent: "close" = "close";
  public static readonly closedEvent: "closed" = "closed";
  public static readonly closingEvent: "closing" = "closing";
  public static readonly developerToolsOpenUrlEvent: "devtools-open-url" = "devtools-open-url";
  public static readonly developerToolsPartition: string = "desktop-developer-tools";
  public static readonly developerToolsPreloadFile: string = "../developer-tools-preload.cjs";
  public static readonly developerToolsFontsChannel: string = "desktop:developerToolsFonts";
  public static readonly developerToolsScheme: string = "devtools://";
  public static readonly developerToolsSchemes: readonly string[] = [Resources.developerToolsScheme, "data:", "blob:"];
  public static readonly developerToolsKeys: readonly string[] = ["F12", "Mod+Shift+I", "Mod+Alt+I"];
  public static readonly developerToolsPlace: string = "developer-tools";
  public static readonly developerToolsShare: number = 0.4;
  public static readonly developerToolsLeastShare: number = 0.1;
  public static readonly developerToolsAway: number = -20000;
  public static readonly dockField: string = "dock";
  public static readonly shareField: string = "share";
  public static readonly bottomShareField: string = "bottomShare";
  public static readonly sideShareField: string = "sideShare";
  public static readonly areasField: string = "areas";
  public static readonly didFinishLoadEvent: "did-finish-load" = "did-finish-load";
  public static readonly detachMode: "detach" = "detach";
  public static readonly developerToolsSides: ReadonlyMap<string, WebViewToolsDock> = new Map([
    ["bottom", WebViewToolsDock.Bottom], ["left", WebViewToolsDock.Left], ["right", WebViewToolsDock.Right], ["undocked", WebViewToolsDock.Window]
  ]);
  public static readonly developerToolsSideNames: Readonly<Record<WebViewToolsDock, string>> = {
    [WebViewToolsDock.Bottom]: "bottom", [WebViewToolsDock.Left]: "left", [WebViewToolsDock.Right]: "right", [WebViewToolsDock.Window]: "undocked"
  };
  public static readonly dockChosenEvent: "dock-chosen" = "dock-chosen";
  public static readonly pressedEvent: "pressed" = "pressed";
  public static readonly developerToolsDockChannel: string = "desktop:developerToolsDock";
  public static readonly developerToolsDockShownChannel: string = "desktop:developerToolsDockShown";
  public static readonly developerToolsWidth: number = 1000;
  public static readonly developerToolsHeight: number = 700;
  public static readonly developerToolsLabel: string = "Developer tools";
  public static readonly developerToolsCodeSize: string = "12px";
  public static readonly developerToolsFonts: readonly string[] = ["--default-font-family"];
  public static readonly developerToolsCodeFonts: readonly string[] = ["--monospace-font-family", "--source-code-font-family"];
  public static readonly developerToolsCodeSizes: readonly string[] = ["--monospace-font-size", "--source-code-font-size"];
  public static readonly panelColor: string = "panel";
  public static readonly textColor: string = "text";
  public static readonly developerToolsOverlays: readonly string[] = [
    "--sys-color-state-hover-on-subtle", "--sys-color-state-hover-on-prominent", "--sys-color-state-focus-highlight"
  ];
  public static readonly developerToolsColors: ReadonlyMap<string, readonly string[]> = new Map([
    [Resources.panelColor, [
      "--sys-color-cdt-base-container", "--sys-color-cdt-base", "--sys-color-base", "--sys-color-base-container", "--sys-color-base-container-elevated",
      "--sys-color-header-container", "--sys-color-surface", "--sys-color-surface1", "--sys-color-surface2", "--sys-color-surface3", "--sys-color-surface4",
      "--sys-color-surface5"
    ]],
    ["hover", [
      "--sys-color-surface-variant", "--sys-color-omnibox-container", "--sys-color-neutral-container", "--sys-color-tonal-container"
    ]],
    [Resources.textColor, ["--sys-color-on-base", "--sys-color-on-surface", "--sys-color-on-tonal-container"]],
    ["text-muted", ["--sys-color-on-surface-secondary", "--sys-color-on-surface-subtle"]],
    ["accent", ["--sys-color-primary", "--sys-color-primary-bright", "--sys-color-state-focus-ring"]],
    ["border", ["--sys-color-divider", "--sys-color-divider-prominent", "--sys-color-neutral-outline", "--sys-color-outline"]],
    ["code-keyword", ["--sys-color-token-tag", "--sys-color-token-keyword", "--sys-color-token-atom"]],
    ["code-variable", ["--sys-color-token-attribute", "--sys-color-token-variable", "--sys-color-token-property"]],
    ["code-string", ["--sys-color-token-attribute-value", "--sys-color-token-string"]],
    ["code-regex", ["--sys-color-token-string-special"]],
    ["code-number", ["--sys-color-token-number"]],
    ["code-comment", ["--sys-color-token-comment"]],
    ["code-type", ["--sys-color-token-type", "--sys-color-token-property-special", "--sys-color-token-builtin"]],
    ["code-function", ["--sys-color-token-definition"]],
    ["code-meta", ["--sys-color-token-meta"]]
  ]);
  public static readonly colorsField: string = "colors";
  public static readonly fontField: string = "font";
  public static readonly codeFontField: string = "codeFont";
  public static readonly facesField: string = "faces";
  public static readonly familyField: string = "family";
  public static readonly weightField: string = "weight";
  public static readonly styleField: string = "style";
  public static readonly isOpenField: string = "isOpen";
  public static readonly fontTextPattern: RegExp = /^[\p{L}\p{N} _.,"'%-]{1,500}$/u;
  public static readonly invalidFont: string = "A font's name, weight and style are short plain text.";
  public static readonly invalidDeveloperToolsLook: string = "The look for the developer tools is not valid.";
  public static readonly themeUpdatedEvent: "updated" = "updated";
  public static readonly systemThemeSource: "system" = "system";
  public static readonly lightThemeSource: "light" = "light";
  public static readonly darkThemeSource: "dark" = "dark";
  public static readonly lightMode: string = "Light";
  public static readonly darkMode: string = "Dark";
  public static readonly clickEvent: "click" = "click";
  public static readonly showEvent: "show" = "show";
  public static readonly hideEvent: "hide" = "hide";
  public static readonly minimizeEvent: "minimize" = "minimize";
  public static readonly restoreEvent: "restore" = "restore";
  public static readonly windowUncoverMilliseconds: number = 300;
  public static readonly focusEvent: "focus" = "focus";
  public static readonly failedEvent: "failed" = "failed";
  public static readonly dataEvent: "data" = "data";
  public static readonly errorEvent: "error" = "error";
  public static readonly abortEvent: "abort" = "abort";
  public static readonly secondInstanceEvent: "second-instance" = "second-instance";
  public static readonly newWindowSwitch: string = "--new-window";
  public static readonly launcherEntryArgument: string = "--launcher-entry=";
  public static readonly taskTitleLimit: number = 255;
  public static readonly newWindowTaskTitle: string = "New window";
  public static readonly newWindowTaskDescription: string = "Open a new window";
  public static readonly newWindowDockLabel: string = "New Window";
  public static readonly argumentQuote: string = "\"";
  public static readonly windowAllClosedEvent: "window-all-closed" = "window-all-closed";
  public static readonly activateEvent: "activate" = "activate";
  public static readonly openUrlEvent: "open-url" = "open-url";
  public static readonly browserProbeSuffix: string = "://example.invalid/";
  public static readonly browserHttp: string = "http";
  public static readonly browserHttps: string = "https";
  public static readonly browserSettings: string = "ms-settings:defaultapps?registeredAppUser=";
  public static readonly browserMime: string = "/usr/bin/xdg-mime";
  public static readonly browserQuery: string = "query";
  public static readonly browserDefault: string = "default";
  public static readonly browserHandler: string = "x-scheme-handler/";
  public static readonly browserDesktopFolder: string = "/usr/share/applications";
  public static readonly browserLinksFolder: string = "pending-links";
  public static readonly browserLinkSuffix: string = ".link";
  public static readonly browserLinkCreate: string = "wx";
  public static readonly browserLinkFailure: string = "Could not read or save a pending browser link.";
  public static readonly openFileEvent: "open-file" = "open-file";
  public static readonly willQuitEvent: "will-quit" = "will-quit";
  public static readonly beforeQuitEvent: "before-quit" = "before-quit";
  public static readonly childProcessGoneEvent: "child-process-gone" = "child-process-gone";
  public static readonly graphicsProcessType: string = "GPU";
  public static readonly launchFailedReason: string = "launch-failed";
  public static readonly unlimitedGraphicsCrashesSwitch: string = "disable-gpu-process-crash-limit";
  public static readonly graphicsStartLimit: number = 3;
  public static readonly graphicsStartWindow: number = 1000;
  public static readonly graphicsRuntimeStopTimeout: number = 1000;
  public static readonly graphicsLostRecord: string = "Chromium's GPU process can't start any more, as when the system stops every process of the app at once, so the app quits.";
  public static readonly resizeEvent: "resize" = "resize";
  public static readonly moveEvent: "move" = "move";
  public static readonly willMoveEvent: "will-move" = "will-move";
  public static readonly willResizeEvent: "will-resize" = "will-resize";
  public static readonly maximizeEvent: "maximize" = "maximize";
  public static readonly unmaximizeEvent: "unmaximize" = "unmaximize";
  public static readonly enterFullScreenEvent: "enter-full-screen" = "enter-full-screen";
  public static readonly leaveFullScreenEvent: "leave-full-screen" = "leave-full-screen";
  public static readonly boundsSaveDelay: number = 500;
  public static readonly connectingShowLimit: number = 2_000;
  public static readonly paintShowLimit: number = 10_000;
  public static readonly blankPageScript: string = "document.querySelector(\"nol-window\")?.hasChildNodes() !== true";
  public static readonly logLineSeparator: string = "\n";
  public static readonly moduleIdPattern: RegExp = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
  public static readonly reloadCrashLimit: number = 10_000;
  public static readonly rendererEndLimit: number = 5_000;
  public static readonly renderProcessGoneEvent: "render-process-gone" = "render-process-gone";
  public static readonly inputEvent: "input-event" = "input-event";
  public static readonly didStartLoadingEvent: "did-start-loading" = "did-start-loading";
  public static readonly didStartNavigationEvent: "did-start-navigation" = "did-start-navigation";
  public static readonly didRedirectNavigationEvent: "did-redirect-navigation" = "did-redirect-navigation";
  public static readonly audioStateChangedEvent: "audio-state-changed" = "audio-state-changed";
  public static readonly contextMenuEvent: "context-menu" = "context-menu";
  public static readonly unresponsiveEvent: "unresponsive" = "unresponsive";
  public static readonly responsiveEvent: "responsive" = "responsive";
  public static readonly cleanExitReason: string = "clean-exit";
  public static readonly noneBoxType: "none" = "none";
  public static readonly warningBoxType: "warning" = "warning";
  public static readonly infoBoxType: "info" = "info";
  public static readonly errorBoxType: "error" = "error";
  public static readonly bundleCommandSegments: readonly string[] = ["..", "Resources", "bin"];
  public static readonly pathCommandFolder: string = "/usr/local/bin";
  public static readonly scriptRunner: string = "/usr/bin/osascript";
  public static readonly administratorScript: readonly string[] = [
    "-e", "on run argv",
    "-e", "set commandLink to quoted form of (item 3 of argv)",
    "-e", "do shell script \"[ -e \" & commandLink & \" ] && [ ! -L \" & commandLink & \" ] && exit 3; /bin/mkdir -p \" & quoted form of (item 2 of argv) & \" && /bin/ln -sfh \" & quoted form of (item 1 of argv) & \" \" & commandLink with prompt (item 4 of argv) with administrator privileges",
    "-e", "end run"
  ];
  public static readonly userCancelledCode: string = "(-128)";
  public static readonly occupiedExitCode: string = "(3)";
  public static readonly missingErrorCode: string = "ENOENT";
  public static readonly existingErrorCode: string = "EEXIST";
  public static readonly filledFolderErrorCodes: readonly string[] = ["ENOTEMPTY", "EEXIST"];
  public static readonly errorCodeField: "code" = "code";
  public static readonly busyFileErrorCodes: readonly string[] = ["EPERM", "EACCES", "EBUSY"];
  public static readonly deniedErrorCodes: readonly string[] = ["EACCES", "EPERM"];
  public static readonly trashNotKept: string = "its drive's Recycle Bin may not keep it, so Windows would delete it";
  public static readonly systemRootVariable: string = "SystemRoot";
  public static readonly defaultSystemRoot: string = "C:\\Windows";
  public static readonly systemProgramsFolder: string = "System32";
  public static readonly volumeProgram: string = "mountvol.exe";
  public static readonly volumeNameOption: string = "/L";
  public static readonly volumeIdPattern: RegExp = /\{[0-9a-f-]+\}/iu;
  public static readonly registryProgram: string = "reg.exe";
  public static readonly registryQuery: string = "query";
  public static readonly registrySubkeysOption: string = "/s";
  public static readonly registryKeyMissingExitCode: number = 1;
  public static readonly registryKeyStartPattern: RegExp = /(?=^HKEY_)/mu;
  public static readonly lineEndPattern: RegExp = /\r?\n/u;
  public static readonly recycleBinKey: string = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\BitBucket";
  public static readonly recycleBinPolicyKeys: readonly string[] = ["HKCU", "HKLM"].map(t => `${t}\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\Explorer`);
  public static readonly recycleBinPolicyPattern: RegExp = /\b(?:RecycleBinSize|NoRecycleFiles)\b/iu;
  public static readonly powerShellProgram: string = "WindowsPowerShell\\v1.0\\powershell.exe";
  public static readonly powerShellOptions: readonly string[] = ["-NoProfile", "-NonInteractive", "-Command"];
  public static readonly fixedDriveKind: string = "Fixed";
  public static readonly recycleBinSizePattern: RegExp = /MaxCapacity\s+REG_DWORD\s+(0x[0-9a-f]+)/iu;
  public static readonly recycleBinKeepsPattern: RegExp = /NukeOnDelete\s+REG_DWORD\s+0x0\b/iu;
  public static readonly recycleBinSpareDivisor: number = 10;
  public static readonly recycleBinSmallestShare: number = 0.05;
  public static readonly bytesPerMebibyte: number = 1_048_576;
  public static readonly trashFailureWithoutCode: string = "the system gave no error code";
  public static readonly missingFolderCodes: readonly string[] = ["ENOENT", "ENOTDIR"];
  public static readonly unreadablePathCodes: readonly string[] = ["ENOENT", "ENOTDIR", "ELOOP", "EINVAL", "EACCES", "EPERM"];
  public static readonly windowStoppedDetail: string = "Reload it to continue. Your layout comes back from the last save.";
  public static readonly windowStoppedAgainDetail: string = "It stopped again right after it was reloaded. The log folder has what it recorded.";
  public static readonly savingUnfinished: string = "This window hasn’t finished saving.";
  public static readonly unsavedTextWarning: string = "Closing now may lose unsaved text.";
  public static readonly keepOpenButton: string = "Keep open";
  public static readonly quitTitle: string = "Work is still running";
  public static readonly quitHint: string = "Wait for it to finish, or stop it now.";
  public static readonly quitWaitingTitle: string = "Waiting for the work to finish";
  public static readonly waitThenQuit: string = "Wait, then quit";
  public static readonly waitThenUpdate: string = "Wait, then update";
  public static readonly stopWorkAndQuit: string = "Stop the work and quit";
  public static readonly stopWorkAndUpdate: string = "Stop the work and update";
  public static readonly quitListLimit: number = 5;
  public static readonly quitShownTimeout: number = 5_000;
  public static readonly quitQuestionHidden: string = "The window's page didn't show the question about work in progress within 5 s, so a message box asks it.";
  public static readonly closeAnywayButton: string = "Close anyway";
  public static readonly windowNotRespondingDetail: string = "You can wait for it or reload it.";
  public static readonly windowNotRespondingLossDetail: string = `${Resources.windowNotRespondingDetail} Reloading loses text that isn't saved yet.`;
  public static readonly reloadButton: string = "Reload";
  public static readonly quitButton: string = "Quit";
  public static readonly waitButton: string = "Wait";
  public static readonly openLogFolderButton: string = "Open log folder";
  public static readonly windowUnresponsive: string = "The window's page stopped responding.";
  public static readonly windowResponsiveAgain: string = "The window's page responds again.";
  public static readonly windowStoppedAgainRecord: string = "The window's page stopped again within 10 s of a reload, so the person was offered the log folder instead of another reload.";
  public static readonly recordedFailureLimit: number = 100;
  public static readonly moreMainProcessFailures: string = "The main process failed again, and its further failures in this run are not logged.";
  public static readonly warningEvent: "warning" = "warning";
  public static readonly uncaughtExceptionEvent: "uncaughtException" = "uncaughtException";
  public static readonly unhandledRejectionEvent: "unhandledRejection" = "unhandledRejection";
  public static readonly quitExitCode: number = 0;
  public static readonly appBundleExtension: string = ".app";
  public static readonly bundleFromProgramSegments: readonly string[] = ["..", "..", ".."];
  public static readonly macApplicationsFolder: string = "/Applications";
  public static readonly macHomeApplicationsFolder: string = "Applications";
  public static readonly homeVariable: string = "HOME";
  public static readonly installFolderStagingPrefix: string = ".";
  public static readonly dittoProgram: string = "/usr/bin/ditto";
  public static readonly installFolderStagingSeparator: string = "-";
  public static readonly installFolderStagingProcessPattern: RegExp = /^[1-9]\d*$/u;
  public static readonly missingProcessErrorCode: string = "ESRCH";
  public static readonly plistProgram: string = "/usr/bin/plutil";
  public static readonly bundleInformationSegments: readonly string[] = ["Contents", "Info.plist"];
  public static readonly bundleIdentifierKey: string = "CFBundleIdentifier";
  public static readonly bundleVersionKey: string = "CFBundleShortVersionString";
  public static readonly removeProgram: string = "/bin/rm";
  public static readonly changeModeProgram: string = "/bin/chmod";
  public static readonly removeAccessListArgument: string = "-N";
  public static readonly removeRecursiveOption: string = "-rf";
  public static readonly failureExitCode: number = CommandLineResources.failureExitCode;
  public static readonly mainWindow: string = "main";
  public static readonly newWindowPrefix: string = "window-";
  public static readonly windowKeyPattern: RegExp = /^(?:main|window-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
  public static readonly deviceNotIdentified: string = "This device has no identity, so the window's layout and Do not disturb are not kept.";
  public static readonly descriptionsField: string = "descriptions";
  public static readonly isWaitingField: string = "isWaiting";
  public static readonly isUpdateField: string = "isUpdate";
  public static readonly noticeField: string = "notice";
  public static readonly numberField: string = "number";
  public static readonly paragraphsField: string = "paragraphs";
  public static readonly quitTextField: string = "quitText";
  public static readonly losesTextField: string = "losesText";
  public static readonly saveFailureLimit: number = 5;
  public static readonly saveFailureTextLimit: number = 1_000;
  public static readonly paragraphBreak: string = "\n\n";
  public static readonly quitNoticeDelay: number = 2_000;
  public static readonly quitNoticeShownTimeout: number = 1_000;
  public static readonly quitNowLimit: number = 3_000;
  public static readonly lastTextRounds: number = 3;
  public static readonly quitExitLimit: number = 2_000;
  public static readonly shutdownEvent: "shutdown" = "shutdown";
  public static readonly shutdownNoticeLimit: number = 5_000;
  public static readonly shutdownQuitLimit: number = 60_000;
  public static readonly quitNowButton: string = "Quit now";
  public static readonly quitAnywayButton: string = "Quit anyway";
  public static readonly busyQuitting: string = "It's very busy and hasn't saved everything.";
  public static readonly quitNowChoice: string = "You can wait, or quit now. Work that is still running stops.";
  public static readonly closeNowChoice: string = "You can wait, or close it now.";
  public static readonly lostByQuitting: string = "If you quit now, what couldn't be saved is lost.";
  public static readonly lostByClosing: string = "If you close it now, what couldn't be saved is lost.";
  public static readonly closeNowButton: string = "Close now";
  public static readonly windowNotClosedYet: string = "This window can't close yet";
  public static readonly unsavedTextLost: string = "Text that isn't saved yet will be lost. Copy it first if you need it.";
  public static readonly quitNowRecord: string = "The person chose to quit now, so the runtime is ended without waiting for its work.";
  public static readonly quitNoticeHidden: string = "The window's page didn't show why it isn't closed yet within 1 s, so a message box shows it.";
  public static readonly windowMinimumWidth: number = 640;
  public static readonly windowMinimumHeight: number = 480;
  public static readonly windowWidth: number = 1280;
  public static readonly windowHeight: number = 800;
  public static readonly windowAreaShare: number = 0.9;
  public static readonly windowRowReach: number = 160;
  public static readonly windowCascadeStep: number = 32;
  public static readonly closeAnswerTimeout: number = 5000;
  public static readonly layoutWriteTimeout: number = 5000;
  public static readonly layoutAskPause: number = 500;
  public static readonly layoutConfirmAttempts: number = 2;
  public static readonly updateEndedBeforeSaved: string = "An update ended before the windows had saved for it, so their answer was left out.";
  public static readonly layoutNotSavedForUpdate: string = "The open tabs of a window couldn't be saved.";
  public static readonly unansweredCodes: readonly FailureCode[] = [FailureCode.Unavailable, FailureCode.Disconnected, FailureCode.DeadlineExceeded, FailureCode.Cancelled];
  public static readonly notificationsRetryDelay: number = 1000;
  public static readonly settingAnswerTimeout: number = 5000;
  public static readonly updateBarrierInterval: number = 1000;
  public static readonly barrierRecheckDelay: number = 100;
  public static readonly barrierRecheckLimit: number = 4;
  public static readonly barrierRecheckDeadline: number = 5000;
  public static readonly barrierRecheckCodes: readonly string[] = ["EPERM", "EACCES", "EBUSY", "EINVAL", "EIO", "EAGAIN", "EMFILE", "ENFILE"];
  public static readonly updatePrepareTimeout: number = 15000;
  public static readonly updateExitWait: number = 10000;
  public static readonly updateResumeWait: number = 10000;
  public static readonly updateStopMargin: number = 10000;
  public static readonly updateExitInterval: number = 250;
  public static readonly runtimeStartWait: number = 15000;
  public static readonly barrierReleaseRetryDelay: number = 1000;
  public static readonly runtimeStartInterval: number = 250;
  public static readonly updateRelaunchLimit: number = 10000;
  public static readonly updateNotRelaunchedInTime: string = "macOS didn't quit to install the update within 10 seconds.";
  public static readonly workSeparator: string = "; ";
  public static readonly separatorMenuType: "separator" = "separator";
  public static readonly checkboxMenuType: "checkbox" = "checkbox";
  public static readonly radioMenuType: "radio" = "radio";
  public static readonly normalMenuType: "normal" = "normal";
  public static readonly undoRole: "undo" = "undo";
  public static readonly undoLabel: string = "Undo";
  public static readonly undoAccelerator: string = "CmdOrCtrl+Z";
  public static readonly redoRole: "redo" = "redo";
  public static readonly cutRole: "cut" = "cut";
  public static readonly copyRole: "copy" = "copy";
  public static readonly pasteRole: "paste" = "paste";
  public static readonly pasteAndMatchStyleRole: "pasteAndMatchStyle" = "pasteAndMatchStyle";
  public static readonly deleteRole: "delete" = "delete";
  public static readonly selectAllRole: "selectAll" = "selectAll";
  public static readonly startSpeakingRole: "startSpeaking" = "startSpeaking";
  public static readonly stopSpeakingRole: "stopSpeaking" = "stopSpeaking";
  public static readonly servicesRole: "services" = "services";
  public static readonly hideRole: "hide" = "hide";
  public static readonly hideOthersRole: "hideOthers" = "hideOthers";
  public static readonly unhideRole: "unhide" = "unhide";
  public static readonly quitRole: "quit" = "quit";
  public static readonly minimizeRole: "minimize" = "minimize";
  public static readonly zoomRole: "zoom" = "zoom";
  public static readonly closeRole: "close" = "close";
  public static readonly frontRole: "front" = "front";
  public static readonly windowRole: "window" = "window";
  public static readonly helpRole: "help" = "help";
  public static readonly pngMimeType: string = "image/png";
  public static readonly killSignal: NodeJS.Signals = "SIGKILL";
  public static readonly probeSignal: number = 0;
  public static readonly argumentSeparator: string = " ";
  public static readonly mediaSourceParts: number = 3;
  public static readonly pipedStdio: "pipe" = "pipe";
  public static readonly datePadLength: number = 2;
  public static readonly datePadCharacter: string = "0";
  public static readonly dateSeparator: string = "-";
  public static readonly userAgentCommentSeparator: string = "; ";
  public static readonly windowsBrowserSystem: string = "Windows NT 10.0; Win64; x64";
  public static readonly macBrowserSystem: string = "Macintosh; Intel Mac OS X 10_15_7";
  public static readonly linuxBrowserSystem: string = "X11; Linux x86_64";
  public static readonly grantByteLength: number = 16;
  public static readonly stagedFolderMode: number = 0o700;
  public static readonly stagedFileMode: number = 0o600;
  public static readonly pngWidthOffset: number = 16;
  public static readonly pngHeightOffset: number = 20;
  public static readonly millisecondsPerSecond: number = 1_000;
  public static readonly maximumProgress: number = 100;
  public static readonly trayLabelSpacesPattern: RegExp = /\s+/g;
  public static readonly trayLabelSpace: string = " ";
  public static readonly mnemonicMarker: string = "&";
  public static readonly escapedMnemonicMarker: string = "&&";
  public static readonly workQueryTimeout: number = 2000;
  public static readonly programTimeout: number = 5000;
  public static readonly programOutputLimit: number = 65536;
  public static readonly gdbusPath: string = "/usr/bin/gdbus";
  public static readonly busOwnerQueryArguments: readonly string[] = [
    "call", "--session", "--dest", "org.freedesktop.DBus", "--object-path", "/org/freedesktop/DBus", "--method", "org.freedesktop.DBus.NameHasOwner"
  ];
  public static readonly busNameUnowned: string = "(false,)";
  public static readonly trayHostQueryArguments: readonly string[] = [
    "call", "--session", "--dest", "org.kde.StatusNotifierWatcher", "--object-path", "/StatusNotifierWatcher",
    "--method", "org.freedesktop.DBus.Properties.Get", "org.kde.StatusNotifierWatcher", "IsStatusNotifierHostRegistered"
  ];
  public static readonly trayHostMonitorArguments: readonly string[] = ["monitor", "--session", "--dest", "org.kde.StatusNotifierWatcher"];
  public static readonly trayHostRegisteredAnswer: string = "(<true>,)";
  public static readonly desktopLookQueryArguments: readonly string[] = [
    "call", "--session", "--dest", "org.freedesktop.portal.Desktop", "--object-path", "/org/freedesktop/portal/desktop",
    "--method", "org.freedesktop.portal.Settings.Read", "org.freedesktop.appearance", "color-scheme"
  ];
  public static readonly desktopLookMonitorArguments: readonly string[] = [
    "monitor", "--session", "--dest", "org.freedesktop.portal.Desktop", "--object-path", "/org/freedesktop/portal/desktop"
  ];
  public static readonly desktopLookDarkAnswer: string = "(<<uint32 1>>,)";
  public static readonly busMonitorFirstDelay: number = 1000;
  public static readonly busMonitorLongestDelay: number = 60_000;
  public static readonly busMonitorDelayGrowth: number = 2;
  public static readonly windowLogLimit: number = 65536;
  public static readonly windowErrorBurst: number = 10;
  public static readonly windowErrorPeriod: number = 60000;
  public static readonly windowErrorsLeftOut: string = "The window reported more than ten errors within a minute; the rest of that minute's errors are left out of the log.";
  public static readonly executableField: string = "executable";
  public static readonly argumentsField: string = "arguments";
  public static readonly isHiddenField: string = "isHidden";
  public static readonly errorFileField: string = "errorFile";
  public static readonly environmentField: string = "environment";
  public static readonly environmentNotText: string = "An environment variable's value must be text.";
  public static readonly processIdField: string = "processId";
  public static readonly startFolderField: "startFolder" = "startFolder";
  public static readonly failureField: string = "failure";
  public static readonly payloadField: string = "payload";
  public static readonly replyNeedsOneOutcome: string = "A start reply carries either a process id or a failure.";
  public static readonly starterEnded: string = "The runtime starter ended before it started the runtime.";
  public static readonly starterAcknowledgement: string = "acknowledged";
  public static readonly utilityEntryRelativePath: string = "../utility-entry.js";
  public static readonly ignoredStdio: "ignore" = "ignore";
  public static readonly messageEvent: "message" = "message";
  public static readonly exitEvent: "exit" = "exit";
  public static readonly xField: string = "x";
  public static readonly yField: string = "y";
  public static readonly widthField: string = "width";
  public static readonly heightField: string = "height";
  public static readonly hasKeyboardField: string = "hasKeyboard";
  public static readonly maximizedField: string = "maximized";
  public static readonly invalidWindowState: string = "The saved window state is not valid.";
  public static readonly positionPairMessage: string = "A window position has both coordinates or neither.";
  public static readonly windowUrlParameter: string = "windowUrl";
  public static readonly timeoutParameter: string = "timeout";
  public static readonly backgroundField: string = "background";
  public static readonly titleBarField: string = "titleBar";
  public static readonly titleBarTextField: string = "titleBarText";
  public static readonly titleBarHeightField: string = "titleBarHeight";
  public static readonly translucentField: string = "translucent";
  public static readonly blurredField: string = "blurred";
  public static readonly invalidAppearance: string = "The window appearance is not valid.";
  public static readonly menusField: string = "menus";
  public static readonly undoField: string = "undo";
  public static readonly placeField: string = "place";
  public static readonly titleField: string = "title";
  public static readonly rowsField: string = "rows";
  public static readonly typeField: "type" = "type";
  public static readonly idField: string = "id";
  public static readonly labelField: string = "label";
  public static readonly keyField: string = "key";
  public static readonly enabledField: string = "enabled";
  public static readonly checkField: string = "check";
  public static readonly checkedField: string = "checked";
  public static readonly commandField: string = "command";
  public static readonly closeTabCommand: string = "desktop.closeTab";
  public static readonly appMenu: string = "desktop.app";
  public static readonly editMenu: string = "desktop.edit";
  public static readonly windowMenu: string = "desktop.window";
  public static readonly helpMenu: string = "desktop.help";
  public static readonly commandKey: string = "Command";
  public static readonly controlKey: string = "Control";
  public static readonly altKey: string = "Alt";
  public static readonly shiftKey: string = "Shift";
  public static readonly acceleratorSeparator: string = "+";
  public static readonly invalidMenuBar: string = "The menu bar is not valid.";
  public static readonly speechLabel: string = "Speech";
  public static readonly editTitle: string = "Edit";
  public static readonly windowTitle: string = "Window";
  public static readonly closeWindowLabel: string = "Close Window";
  public static readonly closeWindowAccelerator: string = "Command+Shift+W";
  public static readonly macMenuKeys: readonly string[] = ["Mod+Q", "Mod+H", "Mod+Alt+H", "Mod+M", "Mod+Shift+W"];
  public static readonly windowMediaSource: string = "window";
  public static readonly mediaSourceSeparator: string = ":";
  public static readonly invalidColor: string = "A window color is a hexadecimal color or an rgb() or rgba() color.";
  public static readonly colorPattern: RegExp = /^(?:#[0-9A-Fa-f]{3,8}|rgba?\([0-9., %/]+\))$/;
  public static readonly validSignatureStatus: number = 0;
  public static readonly signerUnreadable: string = "Windows verified its signature but could not read its signer's name";
  public static readonly publisherUnknown: string = "this build is unsigned, so it has no publisher to check the update's signer against";
  public static readonly updateKeysUnknown: string = "this build is unsigned, so it has no key to check the update's signature against";
  public static readonly updateEntryMissing: string = "the update's information lists no such file";
  public static readonly updateSignatureMissing: string = "the update's information carries no signature for it";
  public static readonly updateHashDiffers: string = "its SHA-512 differs from the update's information";
  public static readonly updateSignatureInvalid: string = "its signature is not by a key this build ships";
  public static readonly updateReadySignatureMissing: string = "the ready update's record carries no signature for it";
  public static readonly updateSignatureField: string = "signature";
  public static readonly updateSignatureLength: number = 64;
  public static readonly publicKeyEncoding: "spki" = "spki";
  public static readonly keyDerFormat: "der" = "der";
  public static readonly nameEscape: string = "\\";
  public static readonly nameQuote: string = "\"";
  public static readonly nameSeparator: string = ",";
  public static readonly nameAssignment: string = "=";
  public static readonly lineBreaks: RegExp = /\s*[\r\n]+\s*/g;
  public static readonly lineJoin: string = " ";
  public static readonly isEndedField: string = "isEnded";
  public static readonly isTimedOutField: string = "isTimedOut";
  public static readonly targetClosedError: string = "target closed";
  public static readonly ipv4Version: number = 4;
  public static readonly ipv6Version: number = 6;
  public static readonly ipv4Separator: string = ".";
  public static readonly ipv6Separator: string = ":";
  public static readonly ipv6ZeroRun: string = "::";
  public static readonly hextetRadix: number = 16;
  public static readonly mappedMarkerHextet: number = 5;
  public static readonly mappedIpv4Marker: number = 0xffff;
  public static readonly embeddedIpv4Hextet: number = 6;
  public static readonly nat64PrefixHextets: number = 2;
  public static readonly byteBits: number = 8;
  public static readonly byteMask: number = 0xff;
  public static readonly nat64First: number = 0x64;
  public static readonly nat64Second: number = 0xff9b;
  public static readonly uniqueLocalMask: number = 0xfe00;
  public static readonly uniqueLocalPrefix: number = 0xfc00;
  public static readonly linkLocalMask: number = 0xffc0;
  public static readonly linkLocalPrefix: number = 0xfe80;
  public static readonly loopbackFirst: number = 127;
  public static readonly privateClassAFirst: number = 10;
  public static readonly privateClassBFirst: number = 172;
  public static readonly privateClassBSecondLow: number = 16;
  public static readonly privateClassBSecondHigh: number = 31;
  public static readonly privateClassCFirst: number = 192;
  public static readonly privateClassCSecond: number = 168;
  public static readonly sharedAddressFirst: number = 100;
  public static readonly sharedAddressSecondLow: number = 64;
  public static readonly sharedAddressSecondHigh: number = 127;
  public static readonly linkLocalFirst: number = 169;
  public static readonly linkLocalSecond: number = 254;
  public static readonly secureIconScheme: string = "https:";
  public static readonly lastSuccessfulStatus: number = 299;
  public static readonly faviconDefaultPath: string = "/favicon.ico";
  public static readonly faviconDecodeWorld: number = 1997;
  public static readonly faviconDecodeTimeout: number = 2000;
  public static readonly faviconFetchTimeout: number = 10_000;
  public static readonly faviconCandidateLimit: number = 4;
  public static readonly faviconLinkLimit: number = 4096;
  public static readonly faviconLinksScript: string = `(() => {
  const links = [];
  for (const link of document.head?.querySelectorAll('link[rel~="icon" i][href]') ?? []) {
    if (links.length >= ${Resources.faviconCandidateLimit})
      break;
    const url = URL.parse(link.href);
    if (!url || !${JSON.stringify(Resources.webViewSchemes)}.includes(url.protocol) || url.href.length > ${Resources.faviconLinkLimit})
      continue;
    url.username = url.password = "";
    if (!links.includes(url.href))
      links.push(url.href);
  }
  return links;
})()`;
  public static readonly faviconByteLimit: number = 1_048_576;
  public static readonly faviconSide: number = 64;
  public static readonly faviconPngLimit: number = 16_384;
  public static readonly faviconBase64Limit: number = 21_848;
  public static readonly faviconHeaderStart: number = 12;
  public static readonly faviconWidthOffset: number = 16;
  public static readonly faviconHeightOffset: number = 20;
  public static readonly faviconHeaderEnd: number = 24;
  public static readonly faviconHeaderType: string = "IHDR";
  public static readonly faviconPngPrefix: string = "data:image/png;base64,";
  public static readonly faviconPngSignature: readonly number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  public static readonly faviconBase64Pattern: RegExp = /^[A-Za-z0-9+/]+={0,2}$/u;
  public static readonly jsonShortEscapes: readonly number[] = [0x08, 0x09, 0x0a, 0x0c, 0x0d, 0x22, 0x5c];
  public static readonly jsonShortEscapeSize: number = 2;
  public static readonly jsonControlLimit: number = 0x20;
  public static readonly jsonUnicodeEscapeSize: number = 6;
  public static readonly surrogateFirst: number = 0xd800;
  public static readonly surrogateLast: number = 0xdfff;
  public static readonly utf8SizeLimits: readonly number[] = [0x80, 0x800];
  public static readonly utf8PairSize: number = 4;

  public static get updateUnderWay(): string {
    return `Another update of ${Resources.applicationName} is under way.`;
  }

  public static get profileNotCleared(): string {
    return "The web view profile's data or cache couldn't be cleared.";
  }

  public static get installerNotCopied(): string {
    return `${Resources.applicationName} couldn't make a protected copy of the update's installer.`;
  }

  public static get updaterNotCreated(): string {
    return `${Resources.applicationName} couldn't start checking for updates.`;
  }

  public static get updateHolderNotFound(): string {
    return `${Resources.applicationName} could not find its own process in the process table.`;
  }

  public static get applicationName(): string {
    return ProductInfo.current.name;
  }

  public static get aboutTitle(): string {
    return `About ${Resources.applicationName}`;
  }

  public static formatMicrophonePlaceInvalid(reason: string): string {
    return `The window named no place for its microphone button that can be used: ${reason}`;
  }

  public static formatMicrophoneConsentNotRead(reason: string): string {
    return `Whether the microphone may be used could not be read, so it stays off: ${reason}`;
  }

  public static formatMicrophoneEnded(reason: string): string {
    return `The microphone was closed: ${reason}.`;
  }

  public static formatMicrophoneFailed(reason: string): string {
    return `The microphone gave no sound: ${reason}`;
  }

  public static formatBrowserRequestFailure(reason: string): string {
    return `Could not ask the system to choose the default browser: ${reason}`;
  }

  public static formatBrowserLink(time: number, first: boolean, id: string): string {
    return `${time}-${first ? 0 : 1}-${id}`;
  }

  public static formatStartupStatePhase(kind: string): string {
    return `runtime startup ${kind}`;
  }

  public static formatUpdateNotAuthorized(website: string | null): string {
    return Object.isNull(website) ? Resources.updateNotAuthorized : `${Resources.updateNotAuthorized} To stop being asked, install the newest .pkg from ${website}.`;
  }

  public static get installFolder(): string | null {
    return ProductInfo.current.installFolder;
  }

  public static formatPermissionRefusedScript(name: string): string {
    return `console.warn(${JSON.stringify(`"${name}" was refused: a page here can't use it, or only right after the person's own press in the frame that asks.`)})`;
  }

  public static formatNotePressScript(press: number): string {
    return `globalThis.noldovaNotePress?.(${press})`;
  }

  public static formatTakePressedLinkScript(address: string, press: number): string {
    return `globalThis.noldovaTakePressedLink?.(${JSON.stringify(address)}, ${press})`;
  }

  public static formatTakeLinkScript(address: string): string {
    return `globalThis.noldovaTakeLink?.(${JSON.stringify(address)}) === true`;
  }

  public static formatCommandLineNotStarted(program: string, reason: string): string {
    return `The command line could not start through ${program}: ${reason}\n`;
  }

  public static formatInstallFolderMoved(bundle: string, target: string): string {
    return `Copied ${bundle} into its install folder, as ${target}, and starts that copy, which moves this one to the Trash.`;
  }

  public static formatInstallFolderNotWritable(bundle: string, target: string, reason: string): string {
    return `${bundle} could not be copied to ${target}, so it keeps running where it is: ${reason}`;
  }

  public static plistExtractArguments(key: string): readonly string[] {
    return ["-extract", key, "raw", "-o", "-"];
  }

  public static formatInstallFolderAlreadyThere(bundle: string, target: string): string {
    return `${target} already holds the app, as new as ${bundle} or newer, so it starts that copy, which moves this one to the Trash.`;
  }

  public static formatInstallFolderTargetExists(bundle: string, target: string, identifiers: readonly string[], versions: readonly string[]): string {
    return `${bundle} stays where it is, since ${target} already exists and is not the same app as new or newer: ${identifiers.join(" and ")}, versions ${versions.join(" and ")}.`;
  }

  public static formatInstallFolderTargetUnread(bundle: string, target: string, reason: string): string {
    return `${bundle} stays where it is, since ${target} already exists and could not be read: ${reason}`;
  }

  public static formatInstallFolderHomeCopyTrashed(copy: string, target: string): string {
    return `${target} holds the app, as new as ${copy} or newer, so the copy in the home folder's Applications was moved to the Trash.`;
  }

  public static formatInstallFolderOldCopyTrashed(copy: string, target: string): string {
    return `${target} holds the app, as new as ${copy} or newer, so the old copy, ${copy}, was moved to the Trash.`;
  }

  public static formatInstallFolderOldCopyKept(copy: string, target: string, reason: string): string {
    return `${target} holds the app, but the old copy, ${copy}, could not be moved to the Trash: ${reason}`;
  }

  public static formatInstallFolderHomeUnknown(target: string, home: string | null): string {
    return `${target} holds the app, but a copy in the home folder's Applications couldn't be looked for, since HOME is ${Object.isNull(home) ? "unset" : `not an absolute path: ${home}`}.`;
  }

  public static formatInstallFolderCopyUnread(copy: string, target: string, reason: string): string {
    return `${copy} stays where it is, since it couldn't be compared with ${target}: ${reason}`;
  }

  public static formatInstallFolderCopyLinked(copy: string, target: string, resolved: string): string {
    return `${copy} stays where it is, since it is not a copy of its own beside ${target}: it resolves to ${resolved}.`;
  }

  public static formatInstallFolderHomeCopyKept(copy: string, target: string, reason: string): string {
    return `${target} holds the app, but the copy in the home folder's Applications, ${copy}, could not be moved to the Trash: ${reason}`;
  }

  public static formatInstallFolderStagingLeft(staging: string, reason: string): string {
    return `The unfinished copy ${staging} could not be removed: ${reason}`;
  }

  public static get appUserModelId(): string {
    return ProductInfo.current.applicationId;
  }

  public static get developmentAppUserModelId(): string {
    return ProductInfo.current.developmentApplicationId;
  }

  public static get updateInstalling(): string {
    return `${Resources.applicationName} is installing an update.`;
  }

  public static get updateInstallingDetail(): string {
    return `Open ${Resources.applicationName} again once the update has finished.`;
  }

  public static get updateRelaunchFailed(): string {
    return `macOS will install the update once ${Resources.applicationName} quits, but ${Resources.applicationName} can't open again by itself.`;
  }

  public static formatUpdateNeedsAdministratorDetail(version: string): string {
    return `Your account can't replace this copy of ${Resources.applicationName}. When you continue, macOS may ask for an administrator's name and password `
      + `before it installs ${Resources.applicationName} ${version} and restarts it.`;
  }

  public static get updateRelaunchFailedDetail(): string {
    return `Open ${Resources.applicationName} once the update has installed.`;
  }

  public static get debianInstallerMissing(): string {
    return `This copy of ${Resources.applicationName} is a Debian package, but this system has no pkexec to ask for an administrator's permission, so it can't install the update.`;
  }

  public static get debianUpdateInstallerMissing(): string {
    return `This copy of ${Resources.applicationName} is a Debian package, but its update installer is missing or can be changed by someone other than root, so it can't install the update.`;
  }

  public static get notAnAppImage(): string {
    return `This copy of ${Resources.applicationName} doesn't run from an AppImage, so it can't install the update.`;
  }

  public static formatUpdateRelaunchFailed(reason: string): string {
    return `The update was handed off, but macOS could not be asked to install it and start the new version, so the main process quits instead: ${reason}`;
  }

  public static get updateUnfinished(): string {
    return `An update of ${Resources.applicationName} may still be installing, or it did not finish.`;
  }

  public static get updateUnfinishedDetail(): string {
    return `If no installer is still running, open ${Resources.applicationName} to go on with the version you have.`;
  }

  public static get openApplicationButton(): string {
    return `Open ${Resources.applicationName}`;
  }

  public static get updateBarrierNotCleared(): string {
    return `${Resources.applicationName} could not clear the unfinished update, so it will quit.`;
  }

  public static get updateBarrierNotClearedDetail(): string {
    return `Open ${Resources.applicationName} again in a moment. If this keeps happening, its log has the reason.`;
  }

  private static get mediaFindScript(): string {
    return `const find = (root, x, y) => {
    for (const element of root.elementsFromPoint(x, y)) {
      if (element.getRootNode() !== root)
        continue;
      if (element.localName === "video" || element.localName === "audio")
        return element;
      const box = element.getBoundingClientRect();
      const page = element.localName === "iframe" ? element.contentDocument : null;
      const inner = element.shadowRoot ? find(element.shadowRoot, x, y)
        : page ? find(page, x - box.left - element.clientLeft, y - box.top - element.clientTop) : null;
      if (inner)
        return inner;
    }
    return null;
  };`;
  }

  private static formatShownPoint(x: number, y: number): string {
    return `visualViewport.offsetLeft + ${x} / visualViewport.scale, visualViewport.offsetTop + ${y} / visualViewport.scale`;
  }

  public static formatVideoMoveScript(x: number, y: number): string {
    return `(() => {
  ${Resources.mediaFindScript}
  const video = find(document, ${Resources.formatShownPoint(x, y)});
  return video?.ownerDocument.defaultView?.noldovaMoveVideo?.(video) === true;
})()`;
  }

  public static formatMediaScript(x: number, y: number, action: string): string {
    return `(() => {
  ${Resources.mediaFindScript}
  const media = find(document, ${Resources.formatShownPoint(x, y)});
  if (media === null)
    return false;
  switch (${JSON.stringify(action)}) {
    case "PlayMedia": media.play().catch(() => undefined); return true;
    case "PauseMedia": media.pause(); return true;
    case "MuteMedia": media.muted = true; return true;
    case "UnmuteMedia": media.muted = false; return true;
    case "LoopMedia": media.loop = true; return true;
    case "StopLoopingMedia": media.loop = false; return true;
    case "ShowMediaControls": media.controls = true; return true;
    case "HideMediaControls": media.controls = false; return true;
  }
  return false;
})()`;
  }

  public static formatMenuFieldScript(menu: number, control: string, until: number): string {
    return `(() => {
  const field = document.activeElement;
  const control = ${JSON.stringify(control)};
  const isRich = control === "none" && document.designMode !== "on" && field instanceof HTMLElement && field !== document.documentElement
    && field.isContentEditable && !field.parentElement?.isContentEditable;
  const isOwn = control === "text-area" ? field instanceof HTMLTextAreaElement : control.startsWith("input-") ? field instanceof HTMLInputElement : isRich;
  const kept = isOwn && Date.now() <= ${until} ? new WeakRef(field) : null;
  Object.defineProperty(globalThis, Symbol.for("noldova.menu"), { configurable: true, value: { menu: ${menu}, field: kept, type: field?.type } });
})()`;
  }

  public static formatMenuFocusScript(menu: number, isEditable: boolean, until: number): string {
    return `(() => {
  if (Date.now() > ${until})
    return false;
  const isControl = element => element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
  const readSelection = field => {
    const selection = getSelection();
    return isControl(field) ? [field.selectionStart, field.selectionEnd]
      : [selection?.anchorNode, selection?.anchorOffset, selection?.focusNode, selection?.focusOffset];
  };
  if (!${isEditable}) {
    const active = document.activeElement;
    if (isControl(active) || active?.isContentEditable)
      return false;
    focus();
    return true;
  }
  const kept = globalThis[Symbol.for("noldova.menu")];
  const field = kept?.menu === ${menu} ? kept.field?.deref() : undefined;
  if (field === undefined || !field.isConnected || field.ownerDocument !== document)
    return false;
  if (isControl(field) ? field.disabled || field.readOnly || field.type !== kept.type : !field.isContentEditable)
    return false;
  const before = readSelection(field);
  if (!isControl(field) && !(field.contains(before[0] ?? null) && field.contains(before[2] ?? null) && before[0]))
    return false;
  field.focus({ preventScroll: true });
  return document.activeElement === field && readSelection(field).every((part, index) => part === before[index]);
})()`;
  }

  public static formatScrollBackScript(x: number, y: number): string {
    return `scrollTo(${x}, ${y})`;
  }

  public static formatAnchorBackScript(anchor: string): string {
    return `(() => { ${Resources.anchorFunctions}const { tag, check: sum, top } = ${anchor}; const found = [...document.getElementsByTagName(tag)].filter(t => holds(t) && check(t) === sum); `
      + "if (found.length !== 1 || found[0].getClientRects().length === 0 || history.scrollRestoration === 'manual' && scrollY !== 0) return false; "
      + "scrollBy({ top: found[0].getBoundingClientRect().top - top, behavior: 'instant' }); return true; })()";
  }

  public static formatLayoutReadAfterFailedWrite(message: string): string {
    return `The window's layout was read after its last write failed or went unanswered, so it may be the layout kept before that write: ${message}`;
  }

  public static formatBarrierNotCleared(message: string): string {
    return `The launch barrier of an unfinished update could not be removed: ${message}`;
  }

  public static formatRelaunchFailed(reason: string): string {
    return `${Resources.applicationName} could not start itself apart from the terminal, so it runs in the terminal and quits when the terminal closes: ${reason}`;
  }

  public static formatMovedTabsNotReleased(reason: string): string {
    return `The tabs moved, but their pages in the window they left could not let go of their sessions: ${reason}`;
  }

  public static formatMovedTabsNotInFront(reason: string): string {
    return `The tabs moved, but their window could not come to the front: ${reason}`;
  }

  public static formatTabsNotMoved(reason: string): string {
    return `The tabs stayed in their window, since moving them failed: ${reason}`;
  }

  public static formatOpenPathRefused(path: string): string {
    return `No module opens the path the app was launched with, so the window opened without it: ${path}`;
  }

  public static formatHandoverFailed(reason: string): string {
    return `The newer ${Resources.applicationName} could not be started for the hand-over, so this one quits without it: ${reason}`;
  }

  public static formatBarrierUnreadable(message: string): string {
    return `The launch barrier could not be read: ${message}`;
  }

  public static formatBarrierUnwatched(message: string): string {
    return `The launch barrier's folder could not be watched, so another main process's update can't close this one: ${message}`;
  }

  public static formatBarrierRechecked(delay: number, message: string): string {
    return `The launch barrier could not be checked after the runtime was lost, so it is checked again in ${delay} ms: ${message}`;
  }

  public static formatBarrierRecheckPlanned(message: string): string {
    return `The launch barrier could not be checked after the runtime was lost, and it is checked again as already planned: ${message}`;
  }

  public static formatBarrierRechecksEnded(message: string): string {
    return `The launch barrier still could not be checked after the runtime was lost when checked again, so it is not tried again: ${message}`;
  }

  public static formatBarrierUnchecked(message: string): string {
    return `The launch barrier could not be checked after the runtime was lost, so it is not tried again: ${message}`;
  }

  public static formatBarrierUnsettled(message: string): string {
    return `The launch barrier could not be settled: ${message}`;
  }

  public static formatModuleSaveUnanswered(window: string): string {
    return `Window ${window} did not answer within 5 seconds before a module was turned off; the person is asked.`;
  }

  public static formatWindowSaveUnanswered(window: number): string {
    return `Window ${window} did not finish saving within 5 seconds.`;
  }

  public static formatWindowSaveGone(window: number): string {
    return `Window ${window} closed before it saved.`;
  }

  public static formatMainProcessUnrecorded(message: string): string {
    return `This main process could not be recorded in its installation, so an update may not wait for it: ${message}`;
  }

  public static formatWebViewStopFailed(view: string, reason: string): string {
    return `Web view ${view} returned to its site list, but its load could not be stopped: ${reason}`;
  }

  public static formatWebViewCommandFailed(module: string, action: string, reason: string): string {
    return `The ${module} module's web view command ${action} failed, so it was answered as unavailable: ${reason}`;
  }

  public static formatWebViewFilterNotAnswered(method: string, reason: string): string {
    return `The runtime didn't answer ${method}, so a web view loads without its module's filter until it does: ${reason}`;
  }

  public static formatWebViewScriptNotSet(view: string, reason: string): string {
    return `Web view ${view} loads a page without its module's script: ${reason}`;
  }

  public static formatWebViewScriptNotRemoved(view: string, reason: string): string {
    return `Web view ${view} keeps a script its next page has no use for, and tries to remove it again then: ${reason}`;
  }

  public static formatWebViewInjectionNotRead(view: string, reason: string): string {
    return `Web view ${view} loads a page without its module's injection: ${reason}`;
  }

  public static formatInjectedScript(origin: string, script: string): string {
    return `if (self.origin === ${JSON.stringify(origin)}) (() => {\n${script}\n})();`;
  }

  public static formatWebViewCommandInvalid(reason: string): string {
    return `The runtime sent a web view command that is not valid, so it was not answered: ${reason}`;
  }

  public static formatTrashCommandInvalid(reason: string): string {
    return `The runtime sent a trash command that is not valid, so it was not answered: ${reason}`;
  }

  public static formatDriveKindCommand(drive: string): string {
    return `[IO.DriveInfo]::new('${drive}').DriveType`;
  }

  public static formatTrashRefused(reason: string): string {
    return `An item was not moved to the trash: ${reason}`;
  }

  public static formatSecretCommandInvalid(reason: string): string {
    return `The runtime sent a secret command that is not valid, so it was not answered: ${reason}`;
  }

  public static formatSharedFileAddress(grant: string): string {
    return `${Resources.sharedFileScheme}://${grant}/`;
  }

  public static formatWindowPageAddress(file: string): string {
    return `${Resources.windowPageOrigin}/${encodeURIComponent(file)}`;
  }

  public static formatWindowPageRefused(name: string | null, reason: string): string {
    const file = Object.isNull(name) ? "at an address that names none of the window app's files" : JSON.stringify(name);
    return `A window page file was not served, ${file}: ${reason}.`;
  }

  public static formatSharedFileRefused(reason: string): string {
    return `A shared file was not served: ${reason}.`;
  }

  public static formatFileNotGranted(name: string, reason: string): string {
    return `${name} was not given to the module: ${reason}`;
  }

  public static formatOfferedFileUnreadable(code: string): string {
    return `it can't be read (${code}).`;
  }

  public static formatOfferedFileUnstaged(code: string): string {
    return `it can't be staged for the module (${code}).`;
  }

  public static formatFilesTakenScript(takesFiles: boolean): string {
    return `globalThis.noldovaTakesFiles = ${takesFiles};`;
  }

  public static formatFilePageScript(takesFiles: boolean): string {
    return `${Resources.formatFilesTakenScript(takesFiles)}${Resources.fileDropScript}`;
  }

  public static formatShortenedSite(end: string): string {
    return `…${end}`;
  }

  public static formatPageFolderQuestion(folder: string, site: string): string {
    return `Upload all files in “${folder}” to ${site}?`;
  }

  public static formatPageFolderDetail(fileCount: number, hasFolders: boolean): string {
    const files = fileCount === 1 ? "The page gets 1 file with its name." : `The page gets ${fileCount.toLocaleString("en-US")} files with their names.`;
    return hasFolders ? `${files} Files in the folders inside are included.` : files;
  }

  public static formatPageFolderRefused(folder: string): string {
    return `“${folder}” can’t be uploaded`;
  }

  public static formatPageFolderNotRead(reason: string): string {
    return `A folder chosen for a page could not be read, so the page did not get it: ${reason}`;
  }

  public static formatWebViewFilesNotGiven(view: string, reason: string): string {
    return `Web view ${view} could not give the page the chosen files: ${reason}`;
  }

  public static formatFileFilterName(extensions: readonly string[]): string {
    return extensions.map(t => `*.${t}`).join(", ");
  }

  public static formatWebViewPortsUnread(reason: string): string {
    return `The runtime's blocked loopback ports could not be read, so web views refuse every loopback address: ${reason}`;
  }

  public static formatWebViewPortsInvalid(reason: string): string {
    return `The runtime sent blocked loopback ports that are not valid, so they were not acknowledged: ${reason}`;
  }

  public static formatSavedPageProfileInvalid(module: string): string {
    return `The savedPageProfile of ${module} is invalid, so saved pages are off.`;
  }

  public static formatSavedPageProfileMismatch(module: string, expected: string, actual: string): string {
    return `The module ${module} opens saved pages in profile ${expected}, so profile ${actual} could not open one.`;
  }

  public static formatWebViewsUnreadable(reason: string): string {
    return `The modules' web view declarations could not be read, so no web view opens: ${reason}`;
  }

  public static formatWebViewPageWithoutView(contentsId: number, origin: string): string {
    return `A page load was refused because its web contents ${contentsId} belong to no web view Noldova Desktop opened: ${origin}`;
  }

  public static formatWebViewNotKept(module: string, view: string, message: string): string {
    return `Web view ${view} of ${module} could not keep its history, so its page will not be restored once it moves and loads its address again: ${message}`;
  }

  public static formatWebViewSessionUnread(module: string, error: string): string {
    return `A web view session of ${module} could not be read, so it was dropped: ${error}`;
  }

  public static formatWebViewSessionLeft(module: string, error: string): string {
    return `A web view session of ${module} could not be opened, so it stays as it is for the next start: ${error}`;
  }

  public static formatWebViewSessionCut(module: string, limit: number): string {
    return `A web view session of ${module} is over ${limit} bytes, so only its current page's address, title and scroll position were kept.`;
  }

  public static formatWebViewPermissionsUnread(module: string, error: string): string {
    return `The permissions of ${module}'s sites could not be read, so its pages ask again: ${error}`;
  }

  public static formatWebViewSoundSitesUnread(module: string, error: string): string {
    return `The sites of ${module} that may start their sound could not be read, so their sound waits for a press: ${error}`;
  }

  public static formatWebViewSoundSitesUnsaved(module: string, error: string): string {
    return `The sites of ${module} that may start their sound could not be saved, so the next start reads the earlier ones: ${error}`;
  }

  public static formatAppLinkNotOpened(protocol: string): string {
    return `The system opened no app for a page's ${protocol} link.`;
  }

  public static formatWebViewPermissionsUnsaved(module: string, error: string): string {
    return `The permissions of ${module}'s sites could not be saved, so the next start reads the earlier ones: ${error}`;
  }

  public static formatWebViewCacheSignFailed(message: string): string {
    return `Whether a profile's cache ended cleanly could not be kept: ${message}`;
  }

  public static formatWebViewStoredAnswerRefused(origin: string): string {
    return `A stored answer of ${origin} came from an address no site may use, so its page stopped loading and the profile's cache is cleared.`;
  }

  public static formatWebViewCacheNotCleared(origin: string | null): string {
    return `The stored answers of ${origin ?? "every site"} could not be cleared, so the profile's requests go past the cache from now on.`;
  }

  public static formatWebViewSystemNotAsked(permission: string, error: string): string {
    return `The system could not be asked for the ${permission}, so the page is refused: ${error}`;
  }

  public static formatWebViewSessionFailed(owner: string, error: string): string {
    return `A web view session of ${owner} could not be written or dropped: ${error}`;
  }

  public static formatWebViewFormsNotWatched(view: string, reason: string): string {
    return `Web view ${view} has a page whose form fields could not be watched, so its text is not kept: ${reason}`;
  }

  public static formatWebViewNotMoved(module: string, view: string): string {
    return `Web view ${view} of ${module} stays in its window, since what it holds could not be read, or would be lost without a question.`;
  }

  public static formatWebViewSessionNotRead(module: string, view: string, error: string): string {
    return `Web view ${view} of ${module} could not read its history to keep its session, so a restart brings back what was saved before: ${error}`;
  }

  public static formatWebViewSessionRefused(module: string, view: string): string {
    return `Web view ${view} of ${module} did not restore its kept session, as its page is not one the view may open now.`;
  }

  public static formatWebViewSessionNotBehind(module: string, view: string, error: string): string {
    return `Web view ${view} of ${module} could not put its kept history behind the address it opens, so it loads the address alone: ${error}`;
  }

  public static formatWebViewSessionNotRestored(module: string, view: string, error: string): string {
    return `Web view ${view} of ${module} could not restore its history, so it loads its last address instead: ${error}`;
  }

  public static formatWebViewScrollNotKept(module: string, view: string): string {
    return `Web view ${view} of ${module} kept no scroll position: its page did not answer where it was scrolled within ${Resources.webViewScrollReadTimeout} ms, or answered no position, so it will not be scrolled back once it moves.`;
  }

  public static formatWebViewScrollNotRestored(module: string, view: string, x: number, y: number, reason: string): string {
    return `Web view ${view} of ${module} was not scrolled back to (${x}, ${y}): ${reason}.`;
  }

  public static formatWebViewScrollKeptPending(module: string, view: string, x: number, y: number): string {
    return `Web view ${view} of ${module} kept the scroll position (${x}, ${y}) its restored page had not been scrolled back to yet, rather than where that page showed.`;
  }

  public static formatWebViewRestoreFailedShown(module: string, view: string, error: string): string {
    return `Web view ${view} of ${module} restored its page with an error (${error}) but shows the kept address, so it is still scrolled back.`;
  }

  public static formatWebViewScrollShown(x: number, y: number): string {
    return `its restored page already showed (${x}, ${y})`;
  }

  public static formatWebViewScrollScriptFailed(error: string): string {
    return `its scroll script failed (${error})`;
  }

  public static formatWebViewDownloadCopy(copy: number, extension: string): string {
    return ` (${copy})${extension}`;
  }

  public static formatQuarantine(seconds: number, app: string): string {
    return `0081;${seconds.toString(16)};${app};`;
  }

  public static formatWebViewDownloadNotMarked(error: string): string {
    return `A web view's download was saved without the mark that it's from the web: ${error}`;
  }

  public static formatWebViewDownloadNotSaved(error: string): string {
    return `A web view's download could not be saved in the Downloads folder: ${error}`;
  }

  public static formatFolderIdentity(device: bigint, inode: bigint, created: bigint): string {
    return `${device}:${inode}:${created}`;
  }

  public static formatWebViewDownloadFolderReplaced(folder: string): string {
    return `Another folder is in the place of the download's own: ${folder}`;
  }

  public static formatWebViewDownloadKept(path: string): string {
    return `The web view's download is kept at ${path}`;
  }

  public static formatWebViewDownloadNotSavedButKept(reason: string, path: string): string {
    return `${reason} It's kept at ${path}`;
  }

  public static formatWebViewDownloadNotAsked(error: string): string {
    return `The save dialog of a web view's download could not be shown: ${error}`;
  }

  public static formatWebViewDownloadFolderLeft(error: string): string {
    return `A web view's download left its temporary folder in the Downloads folder: ${error}`;
  }

  public static formatWebViewEngineFolderUnused(error: string): string {
    return `The engine keeps the first moments of web views' downloads in the Downloads folder, since the app's own folder can't be used: ${error}`;
  }

  public static formatWebViewEngineFileLeft(error: string): string {
    return `A file the engine left of a web view's download could not be removed: ${error}`;
  }

  public static formatWebViewDownloadsFolderUnread(error: string): string {
    return `The Downloads folder could not be found for a web view's download: ${error}`;
  }

  public static formatWebViewGuestLost(module: string, view: string): string {
    return `Web view ${view} of ${module} lost its page before the page could attach, so it was closed.`;
  }

  public static formatWebViewConnectedLate(module: string, view: string): string {
    return `Web view ${view} of ${module} had its page, but the window never said so, so the main process connected them.`;
  }

  public static formatWebViewWithoutPage(module: string, view: string): string {
    return `Web view ${view} of ${module} got no page in time, so it was closed.`;
  }

  public static formatWebViewAttachRefused(windowId: number, partition: string): string {
    return `A <webview> in window ${windowId} was refused, because its partition "${partition}" belongs to no web view the window opened.`;
  }

  public static formatShortcutPress(windowId: number, press: number): string {
    return `${windowId} ${press}`;
  }

  public static formatWebViewProfileTemporary(module: string): string {
    return `The sites of module "${module}" open without their saved sign-ins, which this start can't decrypt. Nothing they save is kept.`;
  }

  public static formatWebViewCookiesUnread(module: string, cause: string): string {
    return `The cookies of module "${module}" can't be read, so they count as protected: ${cause}`;
  }

  public static formatWebViewPartition(module: string, profileKey: string): string {
    return `${Resources.webViewPartitionPrefix}${module}${Resources.webViewPartitionSeparator}${profileKey}`;
  }

  public static formatNotAnAddress(address: string): string {
    return `"${address}" is not an IPv4 or IPv6 address.`;
  }

  public static get untrustedRequest(): string {
    return `Only ${Resources.applicationName}'s own window may call the runtime.`;
  }

  public static get restartName(): string {
    return `${ProductInfo.current.slug}-restart`;
  }

  public static get restartArgumentsNotWritten(): string {
    return `${Resources.applicationName} couldn't keep its data and device folders for the new version, so the update wasn't installed.`;
  }

  public static formatRestartArgumentsFile(installationId: string): string {
    return `${ProductInfo.current.slug}-restart-${installationId}.json`;
  }

  public static formatRestartArgumentsTaken(launchArguments: readonly string[]): string {
    return `The main process runs on the folders of the version it updated: ${launchArguments.join(" ")}`;
  }

  public static readonly updaterOffElevated: string = "Updates are off in this instance, which runs as administrator; the person's own instance checks for them.";

  public static formatElevationUnread(error: string): string {
    return `Whether this process runs as administrator could not be read, so it starts as the person's own instance: ${error}`;
  }

  public static formatRunningElevated(folder: string): string {
    return `This instance runs as administrator, beside the person's own, with its own data directory, ${folder}.`;
  }

  public static formatElevatedFolder(folder: string): string {
    return `${folder}${Resources.elevatedFolderSuffix}`;
  }

  public static formatInstanceFile(file: string, isElevated: boolean): string {
    return isElevated ? `${Resources.elevatedFilePrefix}${file}` : file;
  }

  public static formatRestartArgumentsUnread(error: string): string {
    return `The folders kept for this version could not be read, so it starts on its own: ${error}`;
  }

  public static formatRestartArgumentsNotForgotten(error: string): string {
    return `The folders kept for this version could not be removed after it read them: ${error}`;
  }

  public static formatRestartArgumentsNotRemoved(error: string): string {
    return `The folders kept for the new version could not be removed after the update failed: ${error}`;
  }

  public static formatAppImagePart(name: string, unique: string): string {
    return `.${name}.${unique}.part`;
  }

  public static formatAppImageUnreadable(image: string, reason: string): string {
    return `The AppImage ${image} could not be read, so the update was not installed: ${reason}`;
  }

  public static formatAppImageFolderUnwritable(folder: string, reason: string): string {
    return `The folder ${folder} cannot be written, so the AppImage in it cannot be replaced with the update: ${reason}`;
  }

  public static formatAppImageLeftoverNotRemoved(folder: string): string {
    return `An unfinished copy of an earlier update in ${folder} could not be removed, so the AppImage in it was not replaced.`;
  }

  public static formatDebianUpdateArgumentsRefused(file: string): string {
    return `The update installer refused the arguments it was given for ${file}, so the installed version was left as it was.`;
  }

  public static formatDebianPackageNotInstalled(file: string, reason: string): string {
    return `The Debian package ${file} could not be installed, so the installed version was left as it was: ${reason}`;
  }

  public static formatAppImageNotReplaced(image: string, reason: string): string {
    return `The AppImage ${image} could not be replaced with the update and was left as it was: ${reason}`;
  }

  public static formatAppImageFolderNotSynced(folder: string, reason: string): string {
    return `The AppImage in ${folder} was replaced, but the folder could not be flushed to disk: ${reason}`;
  }

  public static formatShipItLabel(bundleIdentifier: string): string {
    return `${bundleIdentifier}.ShipIt`;
  }

  public static formatSystemLaunchJob(label: string): string {
    return `system/${label}`;
  }

  public static formatShipItUnreadable(reason: string): string {
    return `The installer process of the staged update could not be looked up: ${reason}`;
  }

  public static formatBuildDetails(productVersion: string, fingerprint: string): string {
    return `${Resources.applicationName} ${productVersion}, build ${fingerprint}`;
  }

  public static formatDataFolderDetails(folder: string): string {
    return `Data folder: ${folder}`;
  }

  public static formatDatabasesNotBackedUp(dataDirectory: string, reason: string): string {
    return `${Resources.applicationName} couldn't back up the databases of ${dataDirectory}, so the update didn't start: ${reason}`;
  }

  public static formatUpdateSpaceShort(folder: string, needed: number, free: number): string {
    const neededMegabytes = Resources.formatWholeMegabytes(Math.ceil(needed / Resources.bytesPerMegabyte));
    const freeMegabytes = Resources.formatWholeMegabytes(Math.floor(free / Resources.bytesPerMegabyte));
    return `${Resources.applicationName} needs more disk space for the update, so it didn't start and nothing was changed. `
      + `The drive with ${folder} needs at least ${neededMegabytes} free, and it has ${freeMegabytes} now. `
      + `Free up some space, then choose Restart to update again.`;
  }

  public static formatUpdateDownloadSpaceShort(folder: string, needed: number, free: number): string {
    const neededMegabytes = Resources.formatWholeMegabytes(Math.ceil(needed / Resources.bytesPerMegabyte));
    const freeMegabytes = Resources.formatWholeMegabytes(Math.floor(free / Resources.bytesPerMegabyte));
    return `The newer version needs more disk space. The drive with ${folder} needs at least ${neededMegabytes} free, and it has ${freeMegabytes} now.`;
  }

  public static formatLoopbackUrl(port: number): string {
    return `http://${Resources.loopbackAddress}:${port}`;
  }

  public static formatWholeMegabytes(megabytes: number): string {
    return `${megabytes.toLocaleString(Resources.megabytesLocale)} MB`;
  }

  public static formatRuntimeNotReached(dataDirectory: string): string {
    return `${Resources.applicationName} couldn't reach the runtime of ${dataDirectory} to stop it for the update.`;
  }

  public static formatRuntimeStillStarting(dataDirectory: string): string {
    return `The runtime of ${dataDirectory} was still starting, so it couldn't be stopped for the update.`;
  }

  public static formatUpdateBarrierNotReleased(reason: string): string {
    return `The update's barrier could not be removed after the update stopped, even when tried again: ${reason}`;
  }

  public static formatFailureWithCause(message: string, cause: string): string {
    return `${message} (${cause})`;
  }

  public static formatRuntimeNotFound(dataDirectory: string): string {
    return `The runtime of ${dataDirectory} could not be identified, so it can't be verified to stop for the update.`;
  }

  public static formatStoppedShipItNotRemoved(reason: string): string {
    return `The job of an installed update could not be removed, so it is tried again at the next start: ${reason}`;
  }

  public static formatShipItNotRemoved(reason: string): string {
    return `The staged update could not be withdrawn, so it may install when ${Resources.applicationName} quits: ${reason}`;
  }

  public static formatInstallerUnsigned(installer: string, reason: string): string {
    return `The update's installer ${installer} is not signed by the publisher, so it was not started: ${reason}`;
  }

  public static formatInstallerNotStarted(installer: string, reason: string): string {
    return `The update's installer ${installer} could not be started: ${reason}`;
  }

  public static get iconFolderSegments(): readonly string[] {
    return ProductInfo.current.icons.split(Resources.folderSeparator);
  }

  public static get commandName(): string {
    return ProductInfo.current.slug;
  }

  public static get commandInstalled(): string {
    return `The ${Resources.commandName} command is installed.`;
  }

  public static get commandAlreadyInstalled(): string {
    return `The ${Resources.commandName} command is already installed.`;
  }

  public static get commandNotInstalled(): string {
    return `The ${Resources.commandName} command was not installed.`;
  }

  public static get commandMissingDetail(): string {
    return `This build of ${Resources.applicationName} has no command to link; an installed ${Resources.applicationName} has one.`;
  }

  public static get windowStopped(): string {
    return `${Resources.applicationName}'s window stopped unexpectedly.`;
  }

  public static get windowNotResponding(): string {
    return `${Resources.applicationName}'s window isn't responding.`;
  }

  public static get mainProcessFailed(): string {
    return `${Resources.applicationName} stopped because of an unexpected error.`;
  }

  public static get mainProcessFailedDetail(): string {
    return "Work running in the runtime continues. Changes from the last few seconds may not have been saved. "
      + `Restart ${Resources.applicationName} to go on, or open the log folder to see what happened.`;
  }

  public static get mainProcessFailedBeforeStartDetail(): string {
    return `This happened while ${Resources.applicationName} was starting. Restart ${Resources.applicationName} to try again.`;
  }

  public static get restartButton(): string {
    return `Restart ${Resources.applicationName}`;
  }

  public static get runtimeNotConnected(): string {
    return `${Resources.applicationName} is not connected to its runtime.`;
  }

  public static get starterServiceName(): string {
    return `${Resources.applicationName} runtime starter`;
  }

  public static formatInvalidDevice(file: string): string {
    return `The device identity in ${file} is not valid; remove the file to give this device a new identity.`;
  }

  public static formatWindowStateFailed(method: string, message: string): string {
    return `The runtime refused ${method}: ${message}`;
  }

  public static formatConnectionEnded(code: string, message: string): string {
    return `The main process ended its connection to the runtime, so it connects again (${code}): ${message}`;
  }

  public static formatEndedByMainProcess(code: string, message: string): string {
    return `the main process ended it (${code}): ${message}`;
  }

  public static formatReconnectionStopped(cause: string): string {
    return `The connection to the runtime ended ${Resources.reconnectionDelays.length + 1} times in a row, each within ${Resources.stableConnectionPeriod / 1000} seconds of connecting, so the main process stopped connecting again. The last time, ${cause}`;
  }

  public static formatEventNotForwarded(name: string, reason: string): string {
    return `The runtime's event ${name} could not be passed to the window: ${reason}`;
  }

  public static get openApplicationLabel(): string {
    return `Open ${Resources.applicationName}`;
  }

  public static get quitApplicationLabel(): string {
    return `Quit ${Resources.applicationName}`;
  }

  public static formatMoreWaiting(count: number): string {
    return `and ${count} more waiting`;
  }

  public static formatRunningWork(work: readonly WorkCount[]): string {
    const parts = work.map(t => `${t.count} ${t.count === 1 ? t.kind.one : t.kind.many}`);
    const last = parts.slice(-1).join(String.empty);
    return `${parts.length === 1 ? last : `${parts.slice(0, -1).join(", ")} and ${last}`} running`;
  }

  public static formatRestartToUpdateLabel(version: string): string {
    return `Restart to update to ${version}`;
  }

  public static formatTrayToolTip(running: number, unread: number, isUpdateReady: boolean): string {
    const parts = [...running > 0 ? [`${running} running`] : [], ...unread > 0 ? [`${unread} unread`] : [], ...isUpdateReady ? ["update ready"] : []];
    return parts.length === 0 ? Resources.applicationName : `${Resources.applicationName}: ${parts.join(", ")}`;
  }

  public static formatSettingNotRead(name: string, reason: string): string {
    return `The setting ${name} could not be read for this device, so the main process keeps its last value: ${reason}`;
  }

  public static formatTrayNotShown(reason: string): string {
    return `The tray icon could not be shown: ${reason}`;
  }

  public static formatTrayStateNotRead(reason: string): string {
    return `The tray icon could not read the runtime's work and notifications: ${reason}`;
  }

  public static formatStopAgentsLabel(label: string, refusedKey: string | null): string {
    return Object.isNull(refusedKey) ? label : `${label} (${refusedKey} works only in the app)`;
  }

  public static formatStopKeyRefusedBody(key: string, platform: string): string {
    return `The system refused ${key}, so it stops agents only while ${Resources.applicationName} is in front. Stop agents in its icon's menu in the ${platform === Resources.windowsPlatform ? "notification area" : "tray"} works at any time.`;
  }

  public static formatStopKeyNotTaken(key: string, reason: string): string {
    return `The stop key ${key} could not be taken system-wide, so it works only in the app: ${reason}`;
  }

  public static formatStopKeyNoticeFailed(reason: string): string {
    return `The operating system did not show the notice that the stop key works only in the app: ${reason}`;
  }

  public static formatAgentsStopped(source: string): string {
    return `Agents were stopped by ${source}.`;
  }

  public static formatStopSourceKey(key: string): string {
    return `the stop key ${key}`;
  }

  public static formatAgentsStoppedBody(key: string): string {
    return `${key} stops every agent. To let them go on, choose Resume in ${Resources.applicationName}.`;
  }

  public static formatAgentsStoppedNoticeFailed(reason: string): string {
    return `The operating system did not show the notice that agents are stopped: ${reason}`;
  }

  public static formatAgentCommandFailed(command: string, reason: string): string {
    return `The command ${command} could not run from the stop key or the tray: ${reason}`;
  }

  public static formatAppShortcutsNotRead(reason: string): string {
    return `The window's shortcuts could not be read, so the runtime keeps the last ones: ${reason}`;
  }

  public static formatWindowKeysNotSent(reason: string): string {
    return `The runtime was not told the window keys, so they are sent again when it next connects: ${reason}`;
  }

  public static formatAppSurfaceNotSent(method: string, reason: string): string {
    return `The runtime was not told ${method}, so it is sent again at the next change: ${reason}`;
  }

  public static formatLauncherEntriesNotKept(reason: string): string {
    return `The jump list's entries could not be saved, so the next start knows the ones saved before: ${reason}`;
  }

  public static formatKeptLauncherEntriesNotRead(reason: string): string {
    return `The jump list's saved entries could not be read, so the list has none until the modules give theirs: ${reason}`;
  }

  public static formatLauncherEntriesNotRead(reason: string): string {
    return `The modules' launcher entries could not be read, so the menus wait for their next change: ${reason}`;
  }

  public static formatAwakeNotRead(reason: string): string {
    return `The runtime's asks to keep the computer awake could not be read, so the block waits for their next change: ${reason}`;
  }

  public static formatAgentControlNotRead(reason: string): string {
    return `The runtime's agent control could not be read, so the stop key waits for its next change: ${reason}`;
  }

  public static formatDoNotDisturbNotSet(reason: string): string {
    return `Do not disturb could not be changed from the tray: ${reason}`;
  }

  public static formatWorkNotRead(reason: string): string {
    return `The runtime's work could not be read before quitting, so ${Resources.applicationName} quits without asking: ${reason}`;
  }

  public static formatRuntimeNotStopped(reason: string): string {
    return `The runtime could not be stopped as ${Resources.applicationName} quits: ${reason}`;
  }

  public static formatLeftoverProcess(processId: number, name: string): string {
    return name === String.empty ? `Process ${processId}` : `Process ${processId} (${name})`;
  }

  public static formatLeftoverShown(processId: number, program: string): string {
    return `The person is asked whether to end the runtime that did not answer: process ${processId}, ${program}`;
  }

  public static formatLeftoverNotEnded(reason: string): string {
    return `The runtime that did not answer could not be ended: ${reason}`;
  }

  public static formatRuntimeNotEnded(reason: string): string {
    return `The runtime held the data directory after ${Resources.applicationName} asked it to stop, but could not be ended: ${reason}`;
  }

  public static get trayCloseHintTitle(): string {
    return `${Resources.applicationName} is still running`;
  }

  public static formatTrayCloseHintBody(platform: string): string {
    return `Open it again or quit it from its icon in the ${platform === Resources.windowsPlatform ? "notification area" : "tray"}.`;
  }

  public static formatTrayCloseHintFailed(reason: string): string {
    return `The operating system did not show the hint that ${Resources.applicationName} is still running, so it counts as not shown: ${reason}`;
  }

  public static formatTextsNotKept(reason: string): string {
    return `The unsaved texts kept on the device could not be changed: ${reason}`;
  }

  public static formatKeptTextsNotRead(reason: string): string {
    return `The unsaved texts kept on the device could not be read: ${reason}`;
  }

  public static formatPageDraft(report: number): string {
    return `page ${report}`;
  }

  public static formatTextKept(name: string, hasFiles: boolean): string {
    return hasFiles ? `${name} is kept for next time. Its attached files aren't kept.` : `${name} is kept for next time.`;
  }

  public static formatMoreTextsKept(count: number): string {
    return count === 1 ? "1 more text is kept for next time." : `${count} more texts are kept for next time.`;
  }

  public static formatDeviceStateNotRead(reason: string): string {
    return `The device's state could not be read, so its hints count as not shown and the tray icon follows its default until the runtime answers: ${reason}`;
  }

  public static formatDeviceStateUnsaved(key: string, reason: string): string {
    return `The device could not record ${key} in its state: ${reason}`;
  }

  public static formatModuleLogLine(moduleId: string, line: string): string {
    return `${moduleId}: ${line}`;
  }

  public static formatWindowErrorLine(moduleId: string | null, line: string): string {
    return Object.isNull(moduleId) ? `Window error: ${line}` : `Window error in ${moduleId}: ${line}`;
  }

  public static formatBoundsUnsaved(reason: string): string {
    return `The window's bounds could not be saved: ${reason}`;
  }

  public static formatBoundsLostAtClose(reason: string): string {
    return `The window closed without saving its bounds, because the runtime could not be reached; the last position is lost: ${reason}`;
  }

  public static formatLocalBoundsUnkept(reason: string): string {
    return `The window's bounds from the runtime could not be kept on this device, so its next start waits for the runtime's: ${reason}`;
  }

  public static formatDeveloperToolsShift(x: number, y: number): string {
    return `html { transform: translate(${-x}px, ${-y}px) !important; }`;
  }

  public static formatDeveloperToolsTitle(page: string): string {
    return String.isNullOrWhitespace(page) ? Resources.developerToolsLabel : `${Resources.developerToolsLabel} - ${page}`;
  }

  public static formatDeveloperToolsPlaceUnreadable(failure: string): string {
    return `The kept place of the developer tools couldn't be read, so they open at the bottom: ${failure}`;
  }

  public static formatDeveloperToolsPlaceNotKept(failure: string): string {
    return `The place of the developer tools' window couldn't be kept, so the app's next start opens them where they were before: ${failure}`;
  }

  public static formatDeveloperToolsNotOpened(failure: string): string {
    return `The developer tools of a web view couldn't be opened: ${failure}`;
  }

  public static formatDeveloperToolsPartNotShown(error: string): string {
    return `The developer tools beside an open panel couldn't be shown: ${error}`;
  }

  public static formatLayerPlaceInvalid(windowId: number, failure: string): string {
    return `Window ${windowId}'s place for a layer couldn't be read: ${failure}`;
  }

  public static formatLayerPressScript(press: string): string {
    return `${Resources.layerWatchScript} layerPresses.askAsync(${press});`;
  }

  public static formatLayerPressInvalid(windowId: number, failure: string): string {
    return `Window ${windowId}'s press in a layer couldn't be read: ${failure}`;
  }

  public static formatDeveloperToolsLookInvalid(windowId: number, failure: string): string {
    return `Window ${windowId}'s look for the developer tools couldn't be read: ${failure}`;
  }

  public static formatStyle(name: string, value: string): string {
    return `${name}: ${value} !important;`;
  }

  public static formatOverlay(color: string): string {
    return `color-mix(in srgb, ${color} 7%, transparent)`;
  }

  public static formatDeveloperToolsStyles(styles: readonly string[]): string {
    return `:root, body, :host { ${styles.join(" ")} }`;
  }

  public static formatWindowStateFile(window: string): string {
    return window === Resources.mainWindow ? Resources.windowStateFile : `window-state-${window}.json`;
  }

  public static formatWindowListUnreadable(reason: string): string {
    return `The list of the windows open at the last quit could not be read, so one window opens: ${reason}`;
  }

  public static formatWindowListUnkept(reason: string): string {
    return `The list of the open windows could not be kept, so the next start may open other windows: ${reason}`;
  }

  public static formatLayoutsNotHandedOver(reason: string): string {
    return `The tabs stayed in their window, since the two windows' layouts could not be saved together: ${reason}`;
  }

  public static formatLayoutNotSavedForUpdate(reason: string): string {
    return `The layout of a window could not be saved before an update: ${reason}`;
  }

  public static formatWindowStateNotForgotten(reason: string): string {
    return `The bounds and layout of a window that closed could not be forgotten: ${reason}`;
  }

  public static formatLocalBoundsUnreadable(reason: string): string {
    return `The window's bounds kept on this device could not be read, so it waits for the runtime's: ${reason}`;
  }

  public static formatBoundsNotRestored(reason: string): string {
    return `The window's saved bounds could not be restored, so it opens with its default bounds: ${reason}`;
  }

  public static formatMethodRefused(method: string): string {
    return `The window may not call ${method}; the main process calls the shell's methods itself.`;
  }

  public static formatLogFolderNotOpened(reason: string): string {
    return `The log folder could not be opened: ${reason}`;
  }

  public static formatBackupsFolderNotOpened(reason: string): string {
    return `The backups folder could not be opened: ${reason}`;
  }

  public static formatLicensesNotOpened(reason: string): string {
    return `The licenses could not be opened: ${reason}`;
  }

  public static formatLinkNotOpened(reason: string): string {
    return `A link could not be opened: ${reason}`;
  }

  public static formatFileNotOpened(reason: string): string {
    return `A file was not opened: ${reason}`;
  }

  public static formatFileNotShown(reason: string): string {
    return `A file was not shown in its folder: ${reason}`;
  }

  public static formatSavedFilePart(unique: string): string {
    return `.${unique}.part`;
  }

  public static formatImageNotCopied(reason: string): string {
    return `An image could not be copied: ${reason}`;
  }

  public static formatFileNotSaved(reason: string): string {
    return `A file could not be saved: ${reason}`;
  }

  public static formatDownloadsNotFound(reason: string): string {
    return `The Downloads folder was not found, so the save dialog starts in the system's last folder: ${reason}`;
  }

  public static formatFolderStartNotRead(code: string | undefined): string {
    return `The folder chooser's starting folder could not be read, so it starts where the system starts it: ${code ?? "an error without a code"}.`;
  }

  public static formatNotAFolder(path: string): string {
    return `${path} is not a folder.`;
  }

  public static formatAdministratorPrompt(link: string): string {
    return `${Resources.applicationName} wants to link ${link} to its ${Resources.commandName} command, so that terminals can run it.`;
  }

  public static formatCommandInstalledDetail(link: string): string {
    return `${link} links to the command inside ${Resources.applicationName}. Terminals opened from now on run it as ${Resources.commandName}.`;
  }

  public static formatCommandAlreadyInstalledDetail(link: string): string {
    return `${link} already links to the command inside this ${Resources.applicationName}.`;
  }

  public static formatCommandOccupiedDetail(link: string): string {
    return `${link} is a file that is not a link, so ${Resources.applicationName} leaves it alone. Move or remove it, then install the command again.`;
  }

  public static formatPathCommandFailed(link: string, reason: string): string {
    return `The ${Resources.commandName} command could not be linked at ${link}: ${reason}`;
  }

  public static formatProgramFailed(file: string, reason: string): string {
    return `${file} failed: ${reason}`;
  }

  public static formatSystemNotificationFailed(reason: string): string {
    return `The operating system did not show a notification: ${reason}`;
  }

  public static formatNotificationsNotRead(reason: string): string {
    return `The notifications could not be read, so the operating system shows none until the window reads them again: ${reason}`;
  }

  public static formatDataFolderUnusable(folder: string, reason: string): string {
    return `${Resources.applicationName} cannot use the data folder ${folder}: ${reason}`;
  }

  public static formatFailureDetail(problem: string, advice: string): string {
    return `${problem}\n\n${advice}`;
  }

  public static formatDeviceUnavailable(reason: string): string {
    return `This device's identity could not be read, so window bounds are not kept: ${reason}`;
  }

  public static formatStarterFailed(failure: string): string {
    return `The runtime starter could not start the runtime: ${failure}`;
  }

  public static formatUpdateWork(description: string, dataDirectory: string): string {
    return `${description} (${dataDirectory})`;
  }

  public static formatUpdateRefused(dataDirectory: string, message: string): string {
    return `The runtime of ${dataDirectory} could not prepare for the update: ${message}`;
  }

  public static formatUpdateUnsaved(problems: string): string {
    return `Not everything was saved: ${problems}`;
  }

  public static formatUpdateStopUnanswered(dataDirectory: string, error: string): string {
    return `The runtime of ${dataDirectory} closed or didn't answer when it was asked to stop, so its process decides: ${error}`;
  }

  public static formatProcessesNotExited(processes: string, seconds: number): string {
    return `These programs were still running after ${seconds} seconds: ${processes}.`;
  }

  public static formatUpdateSavedUnsent(message: string): string {
    return `The runtime was not told that the windows had saved for the update: ${message}`;
  }

  public static formatKeyFolderRefused(message: string, reason: string): string {
    return `${message} What the check found: ${reason}`;
  }

  public static formatRuntimeNotStarted(reason: string): string {
    return `The runtime could not be started or reached, so the window offers to try again: ${reason}`;
  }

  public static formatDictionariesUnread(reason: string): string {
    return `The list of shipped dictionaries could not be read, so no spelling language is offered: ${reason}`;
  }

  public static formatDictionaryUncopied(reason: string): string {
    return `A shipped dictionary could not be put in the profile, so its language is not offered: ${reason}`;
  }

  public static formatDictionaryFieldInvalid(value: string): string {
    return `"${value}" is not a language tag or a dictionary file name.`;
  }

  public static formatSpellingLanguagesRefused(languages: string, reason: string): string {
    return `The spell checker refused the languages ${languages}: ${reason}`;
  }

  public static formatSpellingRejected(reason: string): string {
    return `The window's spelling preferences were rejected: ${reason}`;
  }

  public static formatRefusedPageScript(page: string): string {
    return `location.replace(${JSON.stringify(page)})`;
  }

  public static formatRefusedTitle(name: string, origin: string): string {
    return `${name} doesn't open ${origin}`;
  }

  public static formatRefusedReason(name: string): string {
    return `Its address isn't one ${name} opens.`;
  }

  public static formatNamelessRefusedTitle(origin: string): string {
    return `This view doesn't open ${origin}`;
  }

  public static formatRefusedPage(title: string, reason: string, background: string, color: string, nonce: string): string {
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">` +
      `<meta name="color-scheme" content="light dark"><title>${title}</title><style>body{margin:0;padding:1rem;background:${background};color:${color};font:0.875rem/1.4 system-ui,sans-serif}` +
      `h1{margin:0 0 0.5rem;font-size:1rem;font-weight:600;overflow-wrap:anywhere}p{margin:0}</style></head><body data-refused="${nonce}"><h1>${title}</h1><p>${reason}</p></body></html>`;
  }

  public static formatAppearanceUnread(reason: string): string {
    return `The device's last appearance could not be read, so the window starts in the default appearance: ${reason}`;
  }

  public static formatAppearanceUnsaved(reason: string): string {
    return `The device's appearance could not be kept for the next start: ${reason}`;
  }

  public static formatWindowStorageRecordUnread(reason: string): string {
    return `The record that the window's page stored its localStorage couldn't be read, so a lost localStorage isn't noticed in this run: ${reason}`;
  }

  public static formatWindowStorageRecordUnsaved(reason: string): string {
    return `The record that the window's page stored its localStorage couldn't be written: ${reason}`;
  }

  public static formatFileOriginStorageUnread(reason: string): string {
    return `The window's localStorage under file:// couldn't be read, so its keys stay there for the next start: ${reason}`;
  }

  public static formatWindowPageNotLoaded(file: string, reason: string): string {
    return `The window's page ${file} didn't load: ${reason}`;
  }

  public static formatPreferencesRejected(reason: string): string {
    return `The window's appearance preferences are not valid, so they are not kept: ${reason}`;
  }

  public static formatMenuBarRejected(reason: string): string {
    return `The window sent a menu bar that is not valid, so the menu bar is unchanged: ${reason}`;
  }

  public static formatAppearanceRejected(reason: string): string {
    return `The window reported an appearance that is not valid, so it is shown without it: ${reason}`;
  }

  public static formatSingleInstanceLockRefused(processId: number): string {
    return `Another main process owns this data directory, so this one (${processId}) quits and asks that one to show its window.`;
  }

  public static get startRefused(): string {
    return `${Resources.applicationName} could not start`;
  }

  public static formatStartWithoutLockRefused(detail: string): string {
    return `Electron refused the single-instance lock and no other main process answers, so this one shows why and quits: ${detail}`;
  }

  public static formatStartOnFullDisk(folder: string, needed: number, free: number): string {
    return `The disk is full. The drive with ${folder} needs at least ${Resources.formatWholeMegabytes(Math.ceil(needed / Resources.bytesPerMegabyte))} free, `
      + `and it has ${Resources.formatWholeMegabytes(Math.floor(free / Resources.bytesPerMegabyte))} now.`
      + ` Free up some space, then open ${Resources.applicationName} again.`;
  }

  public static formatStartOnFullQuota(folder: string): string {
    return `Your space on the drive with ${folder} is used up. Free up some space, then open ${Resources.applicationName} again.`;
  }

  public static formatStartOnReadOnlyDrive(folder: string): string {
    return `The drive with ${folder} is read-only. Allow changes on the drive, then open ${Resources.applicationName} again.`;
  }

  public static formatStartWithoutFolder(folder: string): string {
    return `The folder ${folder} is missing. Create it, then open ${Resources.applicationName} again.`;
  }

  public static formatStartWithoutPermission(folder: string): string {
    return `${Resources.applicationName} has no permission to write in ${folder}. Allow it to write there, then open ${Resources.applicationName} again.`;
  }

  public static formatStartWithoutWriting(folder: string, reason: string): string {
    return `${Resources.applicationName} couldn't write in ${folder}.`
      + ` Make the folder writable, then open ${Resources.applicationName} again. The system's reason: ${reason}`;
  }

  public static formatProfileHolderUnknown(folder: string): string {
    return `It couldn't be told whether ${Resources.applicationName} is already open with ${folder}.`
      + ` Quit any open ${Resources.applicationName}, then open it again.`;
  }

  public static formatProfileLockRefused(folder: string): string {
    return `The system didn't let ${Resources.applicationName} lock ${folder}, though no other ${Resources.applicationName} has it open.`
      + ` Open ${Resources.applicationName} again.`;
  }

  public static formatProfileTestName(id: string): string {
    return `write-test-${id}`;
  }

  public static formatStandInProfileName(processId: number, id: string): string {
    return `noldova-desktop-${processId}-${id}-profile`;
  }

  public static formatMainProcessLogUnavailable(reason: string): string {
    return `The main process's log could not be written, so its records go to standard error only: ${reason}`;
  }

  public static formatJsonPath(path: string, name: string): string {
    return `${path}.${name}`;
  }

  public static formatQuotedArgument(value: string): string {
    return `"${value}"`;
  }

  public static formatDraftFile(file: string, id: string): string {
    return `${file}.${id}`;
  }

  public static formatTemporaryFile(file: string, id: string): string {
    return `${file}.${id}${Resources.temporarySuffix}`;
  }

  public static formatJsonLine(json: string): string {
    return `${json}${Resources.logLineSeparator}`;
  }

  public static formatBrowserUserAgent(system: string, engineMajor: string, name: string, version: string): string {
    return `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${engineMajor}.0.0.0 Safari/537.36 ${name}/${version}`;
  }

  public static formatFeedUserAgent(slug: string, version: string, comments: readonly string[]): string {
    return `${slug}/${version} (${comments.join(Resources.userAgentCommentSeparator)})`;
  }

  public static formatLogLine(time: string, text: string): string {
    return `${time} ${text}${Resources.logLineSeparator}`;
  }

  public static createCookieControls(isBlocking: boolean): JsonObject {
    return { enableThirdPartyCookieRestriction: isBlocking, disableThirdPartyCookieMetadata: isBlocking, disableThirdPartyCookieHeuristics: isBlocking };
  }

  public static formatPrintWrapScript(key: string, hidesPasskeys: boolean): string {
    return `(() => {
  if ("noldovaPrints" in globalThis)
    return;
  const key = ${JSON.stringify(key)};
  const { Event, MouseEvent, String } = globalThis;
  const { apply, defineProperty } = Reflect;
  const { addEventListener, dispatchEvent, removeEventListener } = EventTarget.prototype;
  const { getAttribute, removeAttribute, setAttribute } = Element.prototype;
  const { toLowerCase } = String.prototype;
  const { get: readState } = Reflect.getOwnPropertyDescriptor(Document.prototype, "readyState");
  const { get: readHidden } = Reflect.getOwnPropertyDescriptor(Document.prototype, "hidden");
  const { get: readPrevented } = Reflect.getOwnPropertyDescriptor(Event.prototype, "defaultPrevented");
  const { adoptNode, execCommand: run } = Document.prototype;
  const show = globalThis.print;
  const port = document.createElement("i");
  const { visualViewport: place } = globalThis;
  let isTaken = false;
  let hold = null;
  const isPrevented = (target, event) => {
    apply(dispatchEvent, target, [event]);
    return apply(readPrevented, event, []);
  };
  const offer = () => {
    apply(adoptNode, document, [port]);
    if (hold !== null)
      apply(addEventListener, port, [key + "${Resources.keyHoldEventSuffix}", hold, { __proto__: null, once: true }]);
    if (isTaken || !isPrevented(place, new MouseEvent(key, { __proto__: null, relatedTarget: port, cancelable: true })))
      return;
    isTaken = true;
    apply(removeEventListener, place, [key + ".ask", offer]);
  };
  const send = event => {
    offer();
    return isPrevented(port, event);
  };
  const isAllowed = () => send(new Event(key, { __proto__: null, cancelable: true }));
  const ask = () => {
    if (isAllowed())
      apply(show, globalThis, []);
  };
  let isWaiting = false;
  defineProperty(globalThis, "noldovaPrints", { __proto__: null, value: true });
  apply(addEventListener, place, [key + ".ask", offer]);
  offer();
  const { print, prompt, execCommand } = {
    print() {
      if (apply(readState, document, []) === "complete" || apply(readHidden, document, []))
        ask();
      else if (!isWaiting) {
        isWaiting = true;
        apply(addEventListener, globalThis, ["load", ask, { __proto__: null, once: true }]);
      }
    },
    prompt(message = "", preset = "") {
      const text = String(message);
      const suggested = String(preset);
      apply(setAttribute, port, ["text", text]);
      apply(setAttribute, port, ["preset", suggested]);
      apply(removeAttribute, port, ["answer"]);
      send(new Event(key + "${Resources.promptEventSuffix}"));
      return apply(getAttribute, port, ["answer"]);
    },
    execCommand(command, ...rest) {
      const name = String(command);
      return apply(toLowerCase, name, []) === "print" && !isAllowed() ? false : apply(run, this, [name, ...rest]);
    }
  };
  defineProperty(globalThis, "print", { __proto__: null, value: print, writable: true, enumerable: true, configurable: true });
  defineProperty(globalThis, "prompt", { __proto__: null, value: prompt, writable: true, enumerable: true, configurable: true });
  defineProperty(Document.prototype, "execCommand", { __proto__: null, value: execCommand, writable: true, enumerable: true, configurable: true });
  ${Resources.videoWrapScript}
  ${Resources.formatKeyStandScript(hidesPasskeys)}
  ${Resources.formatPdfViewerScript()}
})()`;
  }

  private static get videoWrapScript(): string {
    return `const { DOMException, Promise, Proxy, SubmitEvent } = globalThis;
  const { reject } = Promise;
  const { value: moveVideo } = Reflect.getOwnPropertyDescriptor(HTMLVideoElement.prototype, "requestPictureInPicture");
  const { value: leaveVideo } = Reflect.getOwnPropertyDescriptor(Document.prototype, "exitPictureInPicture");
  const mayMove = video => {
    try {
      return send(new SubmitEvent(key + "${Resources.videoEventSuffix}", { __proto__: null, submitter: video, cancelable: true }));
    }
    catch {
      return false;
    }
  };
  const noteLeft = page => {
    try {
      return apply(dispatchEvent, page, [new Event(key + "${Resources.videoLeaveEventSuffix}")]);
    }
    catch {
      return false;
    }
  };
  const requestPictureInPicture = new Proxy(moveVideo, {
    __proto__: null,
    apply: (move, video, values) => mayMove(video)
      ? apply(move, video, values) : apply(reject, Promise, [new DOMException(${JSON.stringify(Resources.videoRefusedText)}, "NotAllowedError")])
  });
  const exitPictureInPicture = new Proxy(leaveVideo, {
    __proto__: null,
    apply: (leave, page, values) => {
      noteLeft(page);
      return apply(leave, page, values);
    }
  });
  defineProperty(HTMLVideoElement.prototype, "requestPictureInPicture", { __proto__: null, value: requestPictureInPicture, writable: true, enumerable: true, configurable: true });
  defineProperty(Document.prototype, "exitPictureInPicture", { __proto__: null, value: exitPictureInPicture, writable: true, enumerable: true, configurable: true });`;
  }

  private static formatKeyStandScript(hidesPasskeys: boolean): string {
    return `const { AbortController, AbortSignal, CredentialsContainer, Object, PublicKeyCredential } = globalThis;
  if (CredentialsContainer !== undefined && PublicKeyCredential !== undefined) {
    const hidesPasskeys = ${hidesPasskeys};
    const { deleteProperty, get: read, getOwnPropertyDescriptor: find } = Reflect;
    const { isArray } = Array;
    const { iterator } = Symbol;
    const { then } = Promise.prototype;
    const { any } = AbortSignal;
    const { get: hasEnded } = find(AbortSignal.prototype, "aborted");
    const { get: readSignal } = find(AbortController.prototype, "signal");
    const { abort } = AbortController.prototype;
    const stands = [];
    const prepare = (holder, name, ask) => {
      const own = find(holder, name);
      if (own !== undefined)
        stands[stands.length] = {
          holder, name,
          own: { __proto__: null, value: new Proxy(own.value, { __proto__: null, apply: ask }), writable: own.writable, enumerable: own.enumerable, configurable: own.configurable }
        };
    };
    const holdKeys = () => {
      for (let index = 0; index < stands.length; index += 1)
        defineProperty(stands[index].holder, stands[index].name, stands[index].own);
    };
    const joinSignals = (first, second) => apply(any, AbortSignal, [{
      __proto__: null,
      [iterator]: () => {
        let count = 0;
        return {
          __proto__: null,
          next: () => {
            count += 1;
            return { __proto__: null, done: count > 2, value: count === 1 ? first : second };
          }
        };
      }
    }]);
    const isWaitingSignal = value => {
      try {
        return !apply(hasEnded, value, []);
      }
      catch {
        return false;
      }
    };
    const hear = (answer, heard) => {
      defineProperty(answer, "constructor", { __proto__: null, value: undefined, configurable: true });
      apply(then, answer, [heard, heard]);
      deleteProperty(answer, "constructor");
    };
    const areAllLocal = ways => {
      if (!isArray(ways) || ways.length === 0)
        return false;
      for (let index = 0; index < ways.length; index += 1)
        if (ways[index] !== "internal" && ways[index] !== "hybrid")
          return false;
      return true;
    };
    const needsPasskey = (request, isNew) => {
      try {
        if (isNew)
          return request.authenticatorSelection?.authenticatorAttachment === "platform";
        const known = request.allowCredentials;
        if (!isArray(known) || known.length === 0)
          return false;
        for (let index = 0; index < known.length; index += 1)
          if (!areAllLocal(known[index].transports))
            return false;
        return true;
      }
      catch {
        return false;
      }
    };
    const refuse = stop => apply(abort, stop, [new DOMException(${JSON.stringify(Resources.keyRefusedText)}, "NotAllowedError")]);
    const askKey = isNew => (native, holder, values) => {
      const options = values[0];
      if (Object(options) !== options)
        return apply(native, holder, values);
      let request;
      let mediation;
      let isAsked = false;
      const answer = apply(native, holder, [new Proxy({}, {
        __proto__: null,
        get: (_, name) => {
          const value = read(options, name, options);
          if (name === "publicKey")
            request = value;
          if (name === "mediation")
            mediation = value;
          if (name !== "signal" || request === undefined || request === null || mediation === "conditional")
            return value;
          if (value !== undefined && !isWaitingSignal(value))
            return value;
          const stop = new AbortController();
          const own = apply(readSignal, stop, []);
          isAsked = !(hidesPasskeys && needsPasskey(request, isNew)) && !send(new Event(key + "${Resources.keyAskEventSuffix}", { __proto__: null, cancelable: true })) && isTaken;
          if (!isAsked) {
            refuse(stop);
            return own;
          }
          apply(addEventListener, port, [key + "${Resources.keyStopEventSuffix}", () => refuse(stop), { __proto__: null, once: true }]);
          return value === undefined ? own : joinSignals(value, own);
        }
      })]);
      if (isAsked)
        hear(answer, () => void send(new Event(key + "${Resources.keyEndEventSuffix}")));
      return answer;
    };
    prepare(CredentialsContainer.prototype, "get", askKey(false));
    prepare(CredentialsContainer.prototype, "create", askKey(true));
    if (hidesPasskeys) {
      prepare(PublicKeyCredential, "isConditionalMediationAvailable", (native, holder, values) => apply(then, apply(native, holder, values), [() => false]));
      prepare(PublicKeyCredential, "getClientCapabilities", (native, holder, values) => apply(then, apply(native, holder, values), [found => {
        for (const name of ${JSON.stringify(Resources.passkeyCapabilities)})
          if (name in found)
            found[name] = false;
        return found;
      }]));
      holdKeys();
    }
    else {
      hold = () => {
        hold = null;
        holdKeys();
      };
      offer();
    }
  }`;
  }

  private static formatKeyWatchScript(tellsKeys: boolean): string {
    return `const tellsKeys = ${tellsKeys};
  let keyPort = null;
  let keys = 0;
  let areKeysTold = false;
  const tellKeys = () => {
    const isAsked = keys > 0;
    if (areKeysTold === isAsked)
      return;
    const tellKey = globalThis.${Resources.videoBinding};
    if (tellKey === undefined) {
      setTimeout(tellKeys, ${Resources.keyTellInterval});
      return;
    }
    areKeysTold = isAsked;
    tellKey(isAsked ? "${WebViewKeyNote.KeyAsked}${Resources.nameSeparator}" + globalThis.origin : "${WebViewKeyNote.KeyEnded}");
  };
  const judgeKey = event => {
    if (globalThis.noldovaPrintRule.isControlled) {
      event.preventDefault();
      console.warn(${JSON.stringify(Resources.keyNotForAgentText)});
    }
    else if (tellsKeys) {
      keys += 1;
      tellKeys();
    }
  };
  const endKey = () => {
    if (keys > 0) {
      keys -= 1;
      tellKeys();
    }
  };
  const askForPort = () => dispatchEvent.call(globalThis.visualViewport, new Event(key + ".ask"));
  const sendKey = name => {
    if (keyPort === null)
      askForPort();
    if (keyPort !== null)
      document.adoptNode(keyPort).dispatchEvent(new Event(key + name));
  };
  globalThis.noldovaHoldKeys = () => {
    if (globalThis.noldovaPrintRule.isControlled)
      sendKey("${Resources.keyHoldEventSuffix}");
  };
  globalThis.noldovaStopKeys = () => sendKey("${Resources.keyStopEventSuffix}");`;
  }

  public static formatPdfViewerScript(): string {
    return `if (globalThis.origin === ${JSON.stringify(Resources.pdfViewerOrigin)}) {
    const saved = new Set();
    const sumAsync = async parts => {
      const text = new TextDecoder("latin1").decode(await new Blob(parts).arrayBuffer());
      const known = text.replace(/\\/ID\\s*\\[(?:[^\\]()<>]|<[^>]*>|\\((?:\\\\.|[^\\\\()])*\\))*\\]/gsu, "");
      return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(known))).join();
    };
    globalThis.${Resources.unsavedPdfName} = async () => {
      const viewer = document.querySelector("pdf-viewer");
      if (viewer === null || viewer.documentDimensions === null)
        return false;
      const isInHand = () => ["text", "non-text"].includes(viewer.formFieldFocus_) || viewer.hasUnsavedEdits_;
      if (isInHand())
        return true;
      await viewer.pluginController_.getSelectedText();
      if (isInHand())
        return true;
      if (!viewer.hasEdits_)
        return false;
      return saved.size === 0 || !saved.has(await sumAsync([(await viewer.pluginController_.save("EDITED")).dataToSave]));
    };
    globalThis.showSaveFilePicker = async ({ suggestedName }) => {
      const parts = [];
      return {
        createWritable: async () => ({
          write: async part => void parts.push(part),
          close: async () => {
            const link = document.createElement("a");
            link.href = URL.createObjectURL(new Blob(parts));
            link.download = suggestedName;
            link.click();
            URL.revokeObjectURL(link.href);
            saved.add(await sumAsync(parts));
          }
        })
      };
    };
    const openTabs = () => Object.assign(chrome.tabs ?? {}, { create: ({ url }) => void open(url, "_blank", "noopener") });
    if (document.readyState === "complete")
      openTabs();
    else
      addEventListener("load", openTabs, { once: true });
  }`;
  }

  public static formatPrintJudgeScript(key: string, isControlled: boolean, host: string | null, suffix: string | null, tellsKeys: boolean, hasVideoButton: boolean = false): string {
    return `(() => {
  const isKnown = Object.hasOwn(globalThis, "noldovaPrintRule");
  globalThis.noldovaPrintRule = ${JSON.stringify({ isControlled, host, suffix })};
  if (globalThis.noldovaPrintRule.isControlled && globalThis.origin === ${JSON.stringify(Resources.pdfViewerOrigin)})
    document.documentElement?.remove();
  if (isKnown) {
    globalThis.noldovaHideVideoButton?.();
    globalThis.noldovaHoldKeys?.();
    return;
  }
  const key = ${JSON.stringify(key)};
  const needsPress = ({ host, suffix }) => {
    const own = URL.parse(origin)?.hostname ?? "";
    return host !== null && own !== host && (suffix === null || !("." + own).endsWith(suffix));
  };
  const judge = event => {
    const rule = globalThis.noldovaPrintRule;
    if (!rule.isControlled && !document.hidden && (!needsPress(rule) || navigator.userActivation.hasBeenActive))
      event.preventDefault();
    else
      console.warn(${JSON.stringify(Resources.printRefusedText)});
  };
  ${Resources.videoWatchScript}${hasVideoButton ? Resources.videoButtonScript : String.empty}
  ${Resources.formatKeyWatchScript(tellsKeys)}
  const { addEventListener, dispatchEvent } = EventTarget.prototype;
  addEventListener.call(globalThis.visualViewport, key, event => {
    event.preventDefault();
    const port = event.relatedTarget;
    port.addEventListener(key, judge);
    port.addEventListener(key + "${Resources.videoEventSuffix}", judgeVideo);
    port.addEventListener(key + "${Resources.keyAskEventSuffix}", judgeKey);
    port.addEventListener(key + "${Resources.keyEndEventSuffix}", endKey);
    keyPort = port;
    globalThis.noldovaHoldKeys();
    port.addEventListener(key + "${Resources.promptEventSuffix}", () => {
      const answer = globalThis.prompt(port.getAttribute("text"), port.getAttribute("preset"));
      if (answer !== null)
        port.setAttribute("answer", answer);
    });
  }, { once: true });
  askForPort();
})()`;
  }

  private static get videoWatchScript(): string {
    return `let small = null;
  let outer = null;
  let isLeftByPage = false;
  let wasInPage = false;
  let pausedAt = -Infinity;
  let looking = 0;
  let isHeard = false;
  const forbids = new MutationObserver(() => {
    isLeftByPage = true;
  });
  const tell = note => globalThis.${Resources.videoBinding}?.(note);
  const hear = () => {
    isHeard = true;
  };
  const hearsPage = () => {
    isHeard = false;
    document.dispatchEvent(new Event(key + "${Resources.videoHearEventSuffix}"));
    return isHeard;
  };
  const readLeave = video => {
    if (isLeftByPage || !hearsPage() || forbids.takeRecords().length > 0 || (wasInPage && !video.isConnected) || video.ended || video.readyState === 0 || video.disablePictureInPicture)
      return "${WebViewVideoNote.Stays}";
    if (!video.paused)
      return "${WebViewVideoNote.PlaysOn}";
    return performance.now() - pausedAt < ${Resources.videoPauseTimeout} && isPauseCertain(video) ? "${WebViewVideoNote.Stays}" : "${WebViewVideoNote.Unknown}";
  };
  const isPauseCertain = video => !document.hidden || video.webkitAudioDecodedByteCount > 0;
  const refuse = () => void document.exitPictureInPicture().catch(() => undefined);
  const enter = video => {
    if (small === video)
      return;
    if (globalThis.noldovaPrintRule.isControlled) {
      refuse();
      return;
    }
    small = video;
    outer = document.pictureInPictureElement;
    isLeftByPage = false;
    wasInPage = video.isConnected;
    forbids.disconnect();
    forbids.observe(video, { attributeFilter: ["disablepictureinpicture"] });
    tell("${WebViewVideoNote.Entered}");
  };
  const leave = event => {
    if (!event.isTrusted || small !== event.target)
      return;
    const note = readLeave(small);
    small = null;
    outer = null;
    forbids.disconnect();
    tell(note);
  };
  const pause = event => {
    if (!event.isTrusted)
      return;
    pausedAt = performance.now();
    if (small === null && isPauseCertain(event.target))
      tell("${WebViewVideoNote.Paused}");
  };
  const judgeVideo = event => {
    if (globalThis.noldovaPrintRule.isControlled) {
      console.warn(${JSON.stringify(Resources.videoRefusedText)});
      return;
    }
    event.preventDefault();
    watch(event.submitter);
    if (navigator.userActivation.isActive)
      tell("${WebViewVideoNote.Asked}");
  };
  const moveOut = video => {
    if (globalThis.noldovaPrintRule.isControlled)
      return false;
    watch(video);
    tell("${WebViewVideoNote.Asked}");
    video.requestPictureInPicture().catch(() => undefined);
    return true;
  };
  const watch = video => {
    video.addEventListener("enterpictureinpicture", follow);
    video.addEventListener("leavepictureinpicture", leave);
    video.addEventListener("pause", pause);
  };
  const move = video => {
    watch(video);
    enter(video);
  };
  const follow = event => {
    if (event.isTrusted)
      move(event.target);
  };
  const followIn = root => {
    let found = root.pictureInPictureElement;
    while (found !== null && found.shadowRoot)
      found = found.shadowRoot.pictureInPictureElement;
    if (!(found instanceof HTMLVideoElement))
      return found;
    move(found);
    return null;
  };
  const look = until => {
    if (followIn(document) !== null && document.pictureInPictureElement !== outer) {
      if (globalThis.noldovaPrintRule.isControlled)
        refuse();
      else
        tell("${WebViewVideoNote.Hidden}");
      return;
    }
    if (performance.now() < until)
      looking = setTimeout(look, ${Resources.videoLookInterval}, until);
  };
  const reachesVideo = event => (event.type === "pointerup" || event.key === "Enter" || event.key === " ")
    && /-|^(video|article|aside|blockquote|body|div|footer|h[1-6]|header|main|nav|p|section|span)$/.test(event.target.localName ?? "");
  const press = event => {
    if (!event.isTrusted || !reachesVideo(event))
      return;
    clearTimeout(looking);
    look(performance.now() + ${Resources.videoLookLimit});
  };
  const noteLeft = () => {
    isLeftByPage = true;
  };
  const watchPage = () => {
    globalThis.addEventListener("enterpictureinpicture", follow, true);
    globalThis.addEventListener("leavepictureinpicture", leave, true);
    globalThis.addEventListener("pointerup", press, true);
    globalThis.addEventListener("keyup", press, true);
    document.addEventListener(key + "${Resources.videoLeaveEventSuffix}", noteLeft);
    document.addEventListener(key + "${Resources.videoHearEventSuffix}", hear);
    if (small === null)
      return;
    watch(small);
    isLeftByPage = true;
    if (small.matches(":picture-in-picture"))
      return;
    small = null;
    outer = null;
    tell("${WebViewVideoNote.Stays}");
  };
  globalThis.noldovaMoveVideo = moveOut;
  globalThis.noldovaFollowVideo = followIn;
  globalThis.noldovaWatchVideos = watchPage;
  watchPage();`;
  }

  public static formatWebViewKeyNotStopped(view: string, reason: string): string {
    return `Web view ${view} could not end a page's request for a security key: ${reason}`;
  }

  private static get videoButtonStyle(): string {
    const { videoButtonSize: size } = Resources;
    return `button { all: initial; box-sizing: border-box; display: flex; align-items: center; gap: 6px; min-width: ${size}px; max-width: 100%; height: ${size}px; padding: 0 6px; border-radius: 4px; color-scheme: light dark;
      background: light-dark(#f8f8f8, #202020); color: light-dark(#3b3b3b, #cccccc); box-shadow: 0 2px 8px #00000055; font: 13px system-ui, sans-serif; white-space: nowrap; }
    svg { flex: none; width: 20px; height: 20px; fill: currentColor; }
    span { display: none; overflow: hidden; padding-right: 4px; text-overflow: ellipsis; }
    button:hover span { display: block; }`;
  }

  private static get videoButtonScript(): string {
    return `
  let shown = null;
  let button = null;
  let pointed = "";
  let hasMoved = true;
  let at = [0, 0];
  let waiting = 0;
  let resting = 0;
  const takeButton = () => {
    button?.remove();
    button = null;
    for (const name of ["pause", "emptied"])
      shown?.removeEventListener(name, hideButton);
    shown = null;
  };
  const hideButton = () => {
    clearTimeout(waiting);
    clearTimeout(resting);
    waiting = 0;
    takeButton();
  };
  const listUnder = (root, x, y) => root.elementsFromPoint(x, y).filter(t => t !== button);
  const isSeen = video => video.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const isUnder = (video, x, y) => {
    const box = video.getBoundingClientRect();
    return getComputedStyle(video).pointerEvents === "none" && x >= box.left && x < box.right && y >= box.top && y < box.bottom;
  };
  const findVideo = (root, x, y) => {
    for (const element of listUnder(root, x, y)) {
      if (element.getRootNode() !== root)
        continue;
      const found = element.localName === "video" ? isSeen(element) ? element : null : element.shadowRoot ? findVideo(element.shadowRoot, x, y) : null;
      if (found)
        return found;
    }
    return [...root.querySelectorAll("video")].find(t => isSeen(t) && isUnder(t, x, y)) ?? null;
  };
  const above = element => element.assignedSlot ?? element.parentElement ?? element.getRootNode().host ?? null;
  const findHome = video => {
    for (let element = video; element !== null; element = above(element))
      if (element.matches(":modal"))
        return element.shadowRoot ?? element;
    return document.documentElement;
  };
  const isCovered = (video, x, y) => {
    const around = new Set();
    for (let element = video; element !== null; element = above(element))
      around.add(element);
    for (let element = listUnder(video.getRootNode(), x, y)[0] ?? null; element !== null && !around.has(element); element = above(element))
      if (["fixed", "sticky"].includes(getComputedStyle(element).position))
        return true;
    return false;
  };
  const mayMove = video => !globalThis.noldovaPrintRule.isControlled && document.pictureInPictureEnabled && !video.disablePictureInPicture
    && !video.paused && !video.ended && video.videoWidth > 0 && !video.matches(":picture-in-picture");
  const draw = () => {
    const make = (space, name, values = {}) => {
      const element = document.createElementNS(space, name);
      for (const [key, value] of Object.entries(values))
        element.setAttribute(key, value);
      return element;
    };
    const html = "http://www.w3.org/1999/xhtml";
    const svg = "http://www.w3.org/2000/svg";
    const style = new CSSStyleSheet();
    style.replaceSync(${JSON.stringify(Resources.videoButtonStyle)});
    const host = make(html, "div");
    const root = host.attachShadow({ mode: "closed" });
    root.adoptedStyleSheets = [style];
    const words = make(html, "span");
    words.textContent = ${JSON.stringify(Resources.videoButtonText)};
    const icon = make(svg, "svg", { viewBox: "0 0 24 24", "aria-hidden": "true" });
    icon.append(make(svg, "path", { "fill-rule": "evenodd", d: "M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 2v12h16V6z" }),
      make(svg, "rect", { x: 11, y: 11, width: 7, height: 5, rx: 1 }));
    const press = make(html, "button", { type: "button", tabindex: "-1", "aria-label": words.textContent });
    press.append(icon, words);
    root.append(press);
    host.popover = "manual";
    return host;
  };
  const place = video => {
    const box = video.getBoundingClientRect();
    const left = Math.max(box.left, 0);
    const top = Math.max(box.top, 0);
    const width = Math.min(box.right, innerWidth) - left;
    const home = findHome(video);
    if (width < ${Resources.videoButtonWidth} || Math.min(box.bottom, innerHeight) - top < ${Resources.videoButtonHeight})
      return false;
    if (shown !== video || button?.parentNode !== home) {
      takeButton();
      shown = video;
      button = draw();
      home.append(button);
      for (const name of ["pause", "emptied"])
        video.addEventListener(name, hideButton);
    }
    const start = left + (width - ${Resources.videoButtonSize}) / 2;
    const look = { all: "initial", position: "fixed", display: "block", left: start + "px", top: top + ${Resources.videoButtonGap} + "px", "max-width": left + width - start - ${Resources.videoButtonGap} + "px" };
    for (const [name, value] of Object.entries(look))
      button.style.setProperty(name, value, "important");
    if (!button.matches(":popover-open"))
      button.showPopover();
    return home.getRootNode().elementFromPoint(start + ${Resources.videoButtonSize} / 2, top + ${Resources.videoButtonGap} + ${Resources.videoButtonSize} / 2) === button;
  };
  const showButton = () => {
    waiting = 0;
    const video = findVideo(document, ...at);
    if (video === null || !mayMove(video) || isCovered(video, ...at) || !place(video)) {
      hideButton();
      return;
    }
    clearTimeout(resting);
    resting = setTimeout(hideButton, ${Resources.videoButtonRest});
  };
  const followVideo = () => {
    if (shown !== null && (findVideo(document, ...at) !== shown || !place(shown)))
      hideButton();
  };
  const readSpot = event => event.screenX + " " + event.screenY;
  const point = event => {
    const spot = readSpot(event);
    if (!event.isTrusted || event.pointerType === "touch" || spot === pointed)
      return;
    pointed = spot;
    hasMoved = true;
    at = [event.clientX, event.clientY];
    if (waiting === 0)
      waiting = setTimeout(showButton, ${Resources.videoButtonWait});
  };
  const leaveView = event => {
    if (event.relatedTarget === null && (hasMoved || readSpot(event) !== pointed))
      hideButton();
  };
  const pressButton = event => {
    if (button === null || event.composedPath()[0] !== button)
      return;
    event.stopImmediatePropagation();
    event.preventDefault();
    if (event.type !== "click" || !event.isTrusted)
      return;
    const video = shown;
    hideButton();
    moveOut(video);
  };
  const watchPointer = () => {
    globalThis.addEventListener("pointermove", point, true);
    globalThis.addEventListener("pointerout", leaveView, true);
    globalThis.addEventListener("fullscreenchange", () => { hasMoved = false; }, true);
    for (const name of ["scroll", "resize"])
      globalThis.addEventListener(name, followVideo, true);
    for (const name of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "auxclick", "dblclick", "contextmenu"])
      globalThis.addEventListener(name, pressButton, true);
  };
  globalThis.noldovaHideVideoButton = hideButton;
  globalThis.noldovaWatchVideos = () => {
    watchPage();
    watchPointer();
  };
  watchPointer();`;
  }

  public static formatWebViewPrintsNotHeld(view: string, reason: string): string {
    return `Web view ${view} has a page without its print rule: ${reason}`;
  }

  public static formatWebViewPrintsLate(asks: readonly string[]): string {
    return `${Resources.webViewEngineLate}: ${asks.join(", ")}`;
  }

  public static formatWebViewPrintAsk(name: string, session: string | null, milliseconds: number): string {
    return `the ${Object.isNull(session) ? "page" : "frame"}'s ${name}, asked ${milliseconds} ms ago`;
  }

  public static formatWebViewPrintAnswered(view: string, name: string, session: string | null, milliseconds: number): string {
    return `Web view ${view} got the engine's late answer for the ${Object.isNull(session) ? "page" : "frame"}'s print ${name} after ${milliseconds} ms`;
  }

  public static formatWebViewPrintGone(view: string, name: string, session: string | null, milliseconds: number, reason: string): string {
    return `Web view ${view} lost the ${Object.isNull(session) ? "page" : "frame"}'s session ${milliseconds} ms after it asked for its print ${name}: ${reason}`;
  }

  public static formatWebViewPageWithoutDialogs(view: string): string {
    return `Web view ${view} loads a page that opens no dialogs until it is loaded again: the engine has not confirmed the print rule`;
  }

  public static formatWebViewFrameWithoutScripts(view: string): string {
    return `Web view ${view} loads a frame without its scripts: the engine has not confirmed the print rule`;
  }

  public static formatWebViewFrameWithoutRule(view: string): string {
    return `Web view ${view} loads a frame with its scripts but without its print rule: the engine has not confirmed it`;
  }

  public static formatPopUpBoxTitle(host: string | null, isQuestion: boolean): string {
    return `${host ?? "This page"} ${isQuestion ? "asks" : "says"}`;
  }

  public static formatPopUpKeyQuestion(origin: string, frameOrigin: string | null): string {
    const { host } = new URL(origin);
    const asking = Object.isNull(frameOrigin) ? host : `${new URL(frameOrigin).host}, on ${host},`;
    return `${asking} asks which account on your security key to use.`;
  }

  public static formatPopUpKeyButton(index: number): string {
    return `Account ${index + 1}`;
  }

  public static formatPopUpKeyAccount(name: string, index: number): string {
    const letters = Array.from(name.replace(/\s+/gu, " ").replace(/[\p{Cc}\p{Cf}]/gu, String.empty).trim());
    const shown = letters.length > Resources.keyBoxNameLimit ? `${letters.slice(0, Resources.keyBoxNameLimit).join(String.empty)}${Resources.trayEllipsis}` : letters.join(String.empty);
    return `${Resources.formatPopUpKeyButton(index)}: ${String.isNullOrEmpty(shown) ? "without a name" : shown}`;
  }

  public static formatPopUpKey(contents: number): string {
    return `pop-up ${contents}`;
  }

  public static formatPopUpName(view: string): string {
    return `${view}'s pop-up`;
  }

  public static formatWebViewPopUpOpened(view: string): string {
    return `Web view ${view} opened a pop-up for a page's popup request on the person's press`;
  }

  public static formatWebViewPopUpPageRefused(view: string): string {
    return `Web view ${view} refused a page its view's allowed sites leave out`;
  }

  public static formatWebViewPopUpNotStarted(view: string, reason: string): string {
    return `Web view ${view} closed before loading anything: its settings could not be set: ${reason}`;
  }

  public static formatWebViewTakesDrops(view: string, reason: string): string {
    return `Web view ${view} has a page or a frame that takes dropped files, or tells of none it refuses: ${reason}`;
  }

  public static formatWebViewPauseNotWatched(view: string, reason: string): string {
    return `Web view ${view} can't tell whether its page is paused in the developer tools: ${reason}`;
  }

  public static formatWebViewVideoNotHeard(view: string, reason: string): string {
    return `Web view ${view} doesn't hear when a page's video moves to a small window or back: ${reason}`;
  }

  public static formatScrollPhaseAddonUrl(platform: string, architecture: string): string {
    return `../native/${platform}-${architecture}/${Resources.scrollPhaseAddonFile}`;
  }

  public static formatNotificationStatusAddonUrl(platform: string, architecture: string): string {
    return `../native/${platform}-${architecture}/${Resources.notificationStatusAddonFile}`;
  }

  public static formatNotificationStatusNotRead(reason: string): string {
    return `The app can't read whether the system blocks its notifications, so Settings says nothing about it: ${reason}`;
  }

  public static formatNotificationSettingsNotOpened(reason: string): string {
    return `The system's notification settings did not open: ${reason}`;
  }

  public static formatMacNotificationSettings(applicationId: string): string {
    return `x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=${applicationId}`;
  }

  public static formatScrollPhasesNotHeard(reason: string): string {
    return `The app doesn't hear when fingers leave the trackpad, so a swipe waits for its scroll to end: ${reason}`;
  }

  public static formatHoldWheel(isHeld: boolean): string {
    return `${Resources.wheelScript}\nnoldovaHoldWheel(${isHeld});`;
  }

  public static formatHoldView(x: number, y: number): string {
    return `noldovaHoldView(${x}, ${y})`;
  }

  public static formatPlaceView(scale: number): string {
    return `noldovaPlaceView(${scale})`;
  }

  public static formatFindPlace(x: number, y: number): string {
    return `function() { return globalThis.noldovaFindPlace(this, ${x}, ${y}); }`;
  }

  public static formatWebViewNotMagnified(view: string, reason: string): string {
    return `Web view ${view} doesn't magnify its page: ${reason}`;
  }

  public static formatWebViewWheelNotHeard(view: string, reason: string): string {
    return `Web view ${view} doesn't hear the wheel while Cmd is down, so a page scrolls in place of zooming: ${reason}`;
  }

  public static formatWebViewHistoryNotHeard(view: string, reason: string): string {
    return `Web view ${view} doesn't hear whether a page handles the presses for its history: ${reason}`;
  }

  public static formatWebViewFrameNotAnswered(view: string, method: string): string {
    return `Web view ${view} no longer holds a frame for the answer to ${method}: it took longer than ${Resources.webViewPrintTimeout} ms`;
  }

  public static formatWebViewFrameRefusedLate(view: string, method: string, reason: string): string {
    return `Web view ${view} got a refusal of ${method} for a frame too late to hold it for that: ${reason}`;
  }

  public static formatWebViewFrameNotStarted(view: string, reason: string): string {
    return `Web view ${view} has a frame without one of its settings: ${reason}`;
  }

  public static createAttachment(): JsonObject {
    return { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [Resources.frameTarget, Resources.workerTarget, Resources.serviceWorkerTarget].map(type => ({ type })) };
  }

  public static formatPrivacyScript(script: string, page: string): string {
    return `((pageOrigin) => {\n${script}\n})(${JSON.stringify(page)});`;
  }

  public static formatPagePrivacyCheck(page: string): string {
    return `if ([${JSON.stringify(page)}, "null"].includes([self.location.origin, ...self.location.ancestorOrigins].at(-1))) `;
  }

  public static formatPagePrivacyScript(script: string, page: string): string {
    return `${Resources.formatPagePrivacyCheck(page)}${Resources.formatPrivacyScript(script, page)}`;
  }

  public static formatPageSignalScript(page: string): string {
    return `${Resources.formatPagePrivacyCheck(page)}${Resources.globalPrivacyControlScript}`;
  }

  public static formatOriginReferrer(origin: string): string {
    return `${origin}/`;
  }

  public static formatWorkerScriptFailed(partition: string): string {
    return `A service worker of ${partition} runs without its profile's privacy settings: ${Resources.workerScriptFailed}`;
  }

  public static formatWebViewPrivacyNotApplied(view: string, reason: string): string {
    return `Web view ${view} loads a page without its profile's privacy settings: ${reason}`;
  }

  public static formatWebViewDevicesPageEnded(view: string): string {
    return `Web view ${view} ends its page's process, since the page didn't leave when the person took back its camera or microphone, and loads it again.`;
  }

  public static createEmptyPage(title: string): object {
    const page = `<!doctype html><meta charset="utf-8"><meta name="color-scheme" content="light dark"><title>${title}</title>`;
    return {
      responseCode: 200,
      responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }, { name: "Cache-Control", value: "no-store" }],
      body: Buffer.from(page, "utf8").toString("base64")
    };
  }

  public static formatWebViewStuckPageEnded(view: string): string {
    return `Web view ${view} ends its page's process, since the page didn't respond and held back the person's load, and starts that load again unless it sends a form.`;
  }

  public static formatWebViewStuckScriptEnded(view: string): string {
    return `Web view ${view} ends its page's running script, since the page didn't respond as the person left it.`;
  }

  public static formatWebViewFormNotSentAgain(view: string, reason: string): string {
    return `Web view ${view} couldn't send its page's form again: ${reason}`;
  }

  public static formatWebViewLoadDropped(view: string): string {
    return `Web view ${view} loads its newest address once more, since the engine dropped that load when an older page showed.`;
  }

  public static formatWebViewSessionRenewed(view: string): string {
    return `Web view ${view} starts its debugger session again, since the engine may still run a script its next page has no use for.`;
  }

  public static formatPartitionUnread(reason: string): string {
    return `The module declarations could not be read before the engine started, so it runs without partitioned connections: ${reason}`;
  }

  public static formatFeatureList(features: string, feature: string): string {
    return `${features},${feature}`;
  }

  public static formatArgumentValuePrefix(name: string): string {
    return `${name}=`;
  }

  public static formatProcessEntry(role: string, processId: number): string {
    return `${role} ${processId}`;
  }

  public static formatWindowShownUnpainted(seconds: number, isLoading: boolean, isCrashed: boolean): string {
    const page = isCrashed ? "its page has crashed" : isLoading ? "its page is still loading" : "its page loaded but did not report its first paint";
    return `The window was shown before it was painted, ${seconds} s after it opened, because ${page}.`;
  }

  public static formatBlankPageLoadedAgain(seconds: number): string {
    return `The window's page loaded but its app did not start, so the window loads it again, ${seconds} s after it opened.`;
  }

  public static formatPageStillUnpainted(seconds: number): string {
    return `The window's page did not report its first paint within ${seconds} s of being loaded again.`;
  }

  public static formatPagePaintedLate(seconds: number): string {
    return `The window's page painted ${seconds} s after it opened, after the window was shown unpainted.`;
  }

  public static formatRendererGone(reason: string, exitCode: number): string {
    return `The window's page stopped: ${reason}, exit code ${exitCode}.`;
  }

  public static formatRendererEnded(processId: number): string {
    return `The window's page did not stop when asked, so the main process ended its process ${processId}.`;
  }

  public static formatNoRendererToEnd(processId: number): string {
    return `The window's page did not stop when asked and has no renderer process of its own to end (${processId}), so the main process reloads it.`;
  }

  public static formatRendererNotEnded(reason: string): string {
    return `The window's page did not stop when asked, and its process could not be ended, so the main process reloads it: ${reason}`;
  }

  public static formatQuitChoice(choice: Exclude<QuitChoice, QuitChoice.QuitNow>, isUpdate: boolean): string {
    switch (choice) {
      case QuitChoice.Wait:
        return isUpdate ? Resources.waitThenUpdate : Resources.waitThenQuit;
      case QuitChoice.Stop:
        return isUpdate ? Resources.stopWorkAndUpdate : Resources.stopWorkAndQuit;
      case QuitChoice.Cancel:
        return Resources.cancelButton;
    }
  }

  public static formatQuitLosingText(): string {
    return `Quit ${Resources.applicationName}?`;
  }

  public static formatTextNotSaved(windows: readonly string[]): string {
    const others = windows.length - 1;
    const more = others > 0 ? ` and ${others} more ${others === 1 ? "window" : "windows"}` : String.empty;
    return `Text${windows.length === 0 ? String.empty : ` in the window "${windows[0]}"${more}`} isn't saved. If you quit now, it's lost.`;
  }

  public static formatWindowName(windowTitle: string): string {
    const end = ` — ${Resources.applicationName}`;
    return windowTitle.endsWith(end) ? windowTitle.slice(0, -end.length) : windowTitle;
  }

  public static formatQuitNotYet(): string {
    return `${Resources.applicationName} can't quit yet`;
  }

  public static formatBusyClosing(): string {
    return `${Resources.applicationName} is very busy and hasn't saved everything.`;
  }

  public static formatNotSaved(): string {
    return `${Resources.applicationName} couldn't save everything`;
  }

  public static formatSaveFailure(title: string, text: string): string {
    return `${title}: ${text}`;
  }

  public static formatQuitDetail(descriptions: readonly string[], isWaiting: boolean, isUpdate: boolean): string {
    const hiddenCount = descriptions.length - Resources.quitListLimit;
    const work = [...descriptions.slice(0, Resources.quitListLimit).map(t => `• ${t}`), ...hiddenCount > 0 ? [`and ${hiddenCount} more`] : []].join("\n");
    if (isWaiting)
      return `${Resources.applicationName} ${isUpdate ? "updates" : "quits"} when this work finishes:\n${work}`;
    return `${Resources.applicationName} is still working on:\n${work}\n\n${Resources.quitHint}`;
  }

  public static formatRecoveryChoice(choice: string): string {
    return `The person chose ${choice}.`;
  }

  public static formatMainProcessFailure(kind: MainProcessFailureKind, error: string): string {
    return `The main process's main process failed with ${kind === MainProcessFailureKind.UnhandledRejection ? "an unhandled rejection" : "an uncaught exception"}: ${error}`;
  }

  public static formatMainProcessNotReleased(error: string): string {
    return `The main process could not stop its watchers and helper programs before it quit: ${error}`;
  }

  public static formatMainProcessBoxFailed(error: string): string {
    return `The main process could not ask what to do after its main process failed, so it quits: ${error}`;
  }

  public static get updateFeedUnreachable(): string {
    return `${Resources.applicationName} couldn't reach its update feed.`;
  }

  public static formatUpdateFeedRefused(status: number): string {
    return `The update feed answered with HTTP status ${status}.`;
  }

  public static formatNewerUpdateFailed(reason: string): string {
    return `Checking for a newer update failed. ${reason}`;
  }

  public static get updateCheckedElsewhere(): string {
    return `Another ${Resources.applicationName} is checking for updates.`;
  }

  public static formatInstallerNotHeld(code: number): string {
    return `The update's installer couldn't be held unchanged for its start (Windows error ${code}).`;
  }

  public static formatUpdateNoLongerOffered(version: string): string {
    return `The update feed no longer offers version ${version}.`;
  }

  public static formatUpdateNeedsAdministrator(bundle: string): string {
    return `This account can't write ${bundle} or its folder, so macOS may ask for an administrator's password to install the update.`;
  }

  public static formatStagedUpdateKept(error: string): string {
    return `A failed handoff left its update staged: ${error}`;
  }

  public static formatHandoffNotRemoved(error: string): string {
    return `The copy of an update's installer could not be removed, so it is removed at the next start: ${error}`;
  }

  public static formatHandoffNotStamped(reason: string): string {
    return `The process that took over the update could not be read to record it in the update's barrier: ${reason}`;
  }

  public static formatHandoffNotRecorded(reason: string): string {
    return `The process that took over the update could not be recorded in the update's barrier: ${reason}`;
  }

  public static formatUpdateLockLeft(error: string): string {
    return `The update check's lock could not be removed, so it stays until this main process checks again or quits: ${error}`;
  }

  public static formatDownloadRefused(reason: string): string {
    return `The downloaded update was refused and is deleted: ${reason}`;
  }

  public static formatUpdateUnsignedAtHandoff(file: string, reason: string): string {
    return `The update ${file} carries no valid signature, so it was not installed: ${reason}`;
  }

  public static formatUpdateNotDeleted(error: string): string {
    return `The update that failed its publisher check could not be deleted: ${error}`;
  }

  public static formatUpdateRestartNotLocked(error: string): string {
    return `Restart to update went on without the update check's lock: ${error}`;
  }

  public static formatSquirrelFeedBroken(error: string): string {
    return `The ready update could not be given to macOS whole: ${error}`;
  }

  public static formatUpdateCheckNotReleased(error: string): string {
    return `The update check could not let go of its lock: ${error}`;
  }

  public static formatDevelopmentFeedRefused(host: string): string {
    return `This development build doesn't check for updates at ${host}; a build that isn't packaged checks only a feed on this machine.`;
  }

  public static formatUpdaterNotCreated(error: string): string {
    return `The updater could not be created, so this main process doesn't check for updates: ${error}`;
  }

  public static formatUpdateStatusOutOfRange(status: number, host: string): string {
    return `An update response from ${host} had HTTP status ${status}, outside ${Resources.lowestFetchStatus} to ${Resources.highestFetchStatus}.`;
  }

  public static formatUpdateRequestCancelled(host: string): string {
    return `An update request to ${host} was cancelled: it is neither the feed's host nor GitHub's release asset host.`;
  }

  public static formatDailyCheckNotRecorded(error: string): string {
    return `The day's first update check could not be recorded, so a later start may mark today's check again: ${error}`;
  }

  public static formatUpdaterMessage(message: string): string {
    return `The updater reported: ${message}`;
  }

  public static formatSignatureInvalid(status: number, message: string): string {
    const code = `0x${status.toString(16).toUpperCase().padStart(8, "0")}`;
    return message.length > 0 ? `its signature is not valid (${code}): ${message}` : `its signature is not valid (${code})`;
  }

  public static formatSignedByAnother(signer: string, publisher: string): string {
    return `it is signed by ${signer}, not by ${publisher}`;
  }

  public static formatUpdateSignatureCheck(milliseconds: number, hasPassed: boolean): string {
    return hasPassed ? `The update's signature check passed in ${milliseconds} ms.` : `The update's signature check failed in ${milliseconds} ms.`;
  }

  public static formatUpdateSignatureUnchecked(error: string): string {
    return `its signature could not be checked: ${error}`;
  }

  public static formatUpdateTarget(platform: string, architecture: string): string {
    return `${platform}-${architecture}`;
  }

  public static formatUpdateSignatureMessage(version: string, target: string, name: string, sha512: string): string {
    return `noldova-desktop-update/1\n${version}\n${target}\n${name}\n${sha512}\n`;
  }

  public static formatPublisherCheck(milliseconds: number, hasPassed: boolean): string {
    return hasPassed ? `The update's publisher check passed in ${milliseconds} ms.` : `The update's publisher check failed in ${milliseconds} ms.`;
  }

  public static formatUpdateFailed(error: string): string {
    return `The update failed: ${error}`;
  }

  public static formatUpdateInstalled(version: string): string {
    return `version ${version} is no newer than the installed one`;
  }

  public static readonly updateRecordUnread: string = "The ready update's record could not be read.";

  public static formatUpdateRecordUnread(reason: string): string {
    return `The ready update's record could not be read, so it stays, and no update is looked for until it can be: ${reason}`;
  }

  public static formatUpdateRecordDropped(reason: string): string {
    return `The ready update's record was removed, since ${reason}.`;
  }

  public static formatUpdateNotRecorded(error: string): string {
    return `The ready update could not be recorded, so it downloads again after a restart: ${error}`;
  }

  public static formatUpdateNotPosted(message: string): string {
    return `The runtime refused the ready update's notification, so the main process posts it again when the runtime is ready: ${message}`;
  }

  public static formatUpdateNotNotified(error: string): string {
    return `The ready update's notification could not be posted or recorded: ${error}`;
  }

  public static formatUpdateReadyTitle(version: string): string {
    return `${Resources.applicationName} ${version} is ready to install.`;
  }

  public static formatChannelFile(platform: string, architecture: string): string {
    return `latest-${platform}-${architecture}.yml`;
  }

  public static formatPackageFile(productName: string, platform: string, architecture: string, extension: string): string {
    return `${productName.replace(Resources.productFileNameDroppedPattern, String.empty)}-${platform}-${architecture}.${extension}`;
  }

  public static formatReleasedPackageFile(productName: string, version: string, platform: string, architecture: string, extension: string): string {
    return `${productName.replace(Resources.productFileNameDroppedPattern, String.empty)}-${version}-${platform}-${architecture}.${extension}`;
  }

  public static formatUpdateCacheFolder(slug: string, installationId: string): string {
    return `${slug}${Resources.updateCacheSuffix}${installationId}`;
  }

  public static formatWindowSize(name: string, minimum: number): string {
    return `The window ${name} is a whole number of at least ${minimum} pixels.`;
  }

  public static formatFormBoundary(contentType: string, boundary: string): string {
    return `${contentType}; boundary=${boundary}`;
  }

  public static formatIpv4(first: number, second: number, third: number, fourth: number): string {
    return `${first}.${second}.${third}.${fourth}`;
  }

  public static formatSitePage(origin: string): string {
    return `${origin}/`;
  }

  public static formatKeepsSideways(sideways: number, since: number): string {
    return `function() { return globalThis.noldovaKeepsSideways(this, ${sideways}, ${since}); }`;
  }

  public static formatHistoryKey(stroke: IKeyStroke): string {
    return `${stroke.altKey ? "Alt" : "Meta"}+${stroke.code}`;
  }

  public static formatHostPage(host: string): string {
    return `http://${host}/`;
  }

  public static formatStrictCheck(host: string, id: string): string {
    return `http://${host}/${id}`;
  }

  public static formatSubdomainSuffix(hostname: string): string {
    return `.${hostname}`;
  }

  public static formatFaviconDecodeScript(source: string): string {
    return `(async () => {
  const bytes = Uint8Array.from(atob("${source}"), t => t.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes])).catch(() => null);
  const draw = (source, width, height) => {
    const scale = Math.min(1, ${Resources.faviconSide} / Math.max(width, height));
    const target = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    target.getContext("2d").drawImage(source, 0, 0, target.width, target.height);
    return target;
  };
  let canvas;
  if (bitmap) {
    canvas = draw(bitmap, bitmap.width, bitmap.height);
    bitmap.close();
  } else {
    const icon = new Image();
    const url = URL.createObjectURL(new Blob([bytes], { type: "image/svg+xml" }));
    try {
      icon.src = url;
      await icon.decode();
      canvas = icon.naturalWidth && icon.naturalHeight ? draw(icon, icon.naturalWidth, icon.naturalHeight)
        : draw(icon, ${Resources.faviconSide}, ${Resources.faviconSide});
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const png = new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer());
  let text = "";
  for (const value of png)
    text += String.fromCharCode(value);
  return btoa(text);
})().catch(() => null)`;
  }
}
