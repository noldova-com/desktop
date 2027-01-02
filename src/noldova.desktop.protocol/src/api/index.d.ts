/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Exception, ExceptionOptions } from "@noldova/context.exceptions";
import type { JsonObject, JsonReader, JsonValue } from "@noldova/context.json";

/**
 * The kinds of message the local protocol carries. A message's `kind` field
 * on the wire holds one of these values.
 */
export declare enum WireMessageKind {
  /**
   * The first message of a connection: the client's build identity and its
   * capability token.
   */
  Handshake = "Handshake",

  /**
   * A call of a method, answered by one response with the same id.
   */
  Request = "Request",

  /**
   * The answer to a handshake or a request.
   */
  Response = "Response",

  /**
   * A notification to connected clients; it is not answered.
   */
  Event = "Event",

  /**
   * Asks the runtime to stop an unanswered request.
   */
  Cancel = "Cancel"
}

/**
 * Why a request, a handshake or a connection failed.
 */
export declare enum FailureCode {
  /**
   * A frame is not a valid message.
   */
  InvalidMessage = "InvalidMessage",

  /**
   * A frame exceeds the connection's maximum length. A frame received over the limit closes the connection; a request or
   * answer over the limit is never sent, and only its call fails.
   */
  FrameTooLarge = "FrameTooLarge",

  /**
   * The client speaks another protocol version than the runtime.
   */
  UnsupportedVersion = "UnsupportedVersion",

  /**
   * The client comes from another build than the runtime. The failure's
   * details are a `RuntimeHandover`.
   */
  BuildMismatch = "BuildMismatch",

  /**
   * The data directory holds data written by a release that predates the
   * shell, which the runtime refuses to open. The failure's details are a
   * `PreShellData`; `desktop.moveAside` moves that data aside at the person's
   * request.
   */
  PreShellData = "PreShellData",

  /**
   * The handshake's capability token is wrong, or the connection has not
   * completed its handshake.
   */
  Unauthorized = "Unauthorized",

  /**
   * No active part registered the requested method.
   */
  UnknownMethod = "UnknownMethod",

  /**
   * The request's payload breaks the method's contract.
   */
  InvalidParams = "InvalidParams",

  /**
   * The request names something that does not exist.
   */
  NotFound = "NotFound",

  /**
   * The request conflicts with the current state.
   */
  Conflict = "Conflict",

  /**
   * The request was cancelled before it completed.
   */
  Cancelled = "Cancelled",

  /**
   * The request did not complete within its time limit.
   */
  DeadlineExceeded = "DeadlineExceeded",

  /**
   * The runtime cannot serve the request now, such as while it shuts down.
   */
  Unavailable = "Unavailable",

  /**
   * The client has no connection to the runtime, or the connection ended
   * before the answer. Clients produce it; the runtime never sends it.
   */
  Disconnected = "Disconnected",

  /**
   * The runtime is preparing for an update, so it accepts no new client and
   * no request other than `desktop.updateSaved`, `desktop.work` and `desktop.stop`.
   */
  Updating = "Updating",

  /**
   * The runtime failed unexpectedly.
   */
  Internal = "Internal"
}

/**
 * How serious a notification is; each severity has its own icon.
 */
export declare enum NotificationSeverity {
  /**
   * Something the person may want to know.
   */
  Info = "Info",

  /**
   * Something that finished well.
   */
  Success = "Success",

  /**
   * Something the person should look at.
   */
  Warning = "Warning",

  /**
   * Something that failed.
   */
  Error = "Error"
}

/**
 * Where a module stands in the runtime, as `desktop.modules` reports it.
 */
export declare enum ModuleState {
  /**
   * The module's runtime part, if any, and all its dependencies activated.
   */
  Active = "Active",

  /**
   * The module's runtime part could not be loaded or failed to activate.
   */
  Failed = "Failed",

  /**
   * A module the module depends on is not active, so it was not activated.
   */
  Blocked = "Blocked",

  /**
   * The module's switch setting is `false`, so no host activates it.
   */
  Off = "Off",

  /**
   * The module's `platforms` don't name the platform the app runs on, so no
   * host activates it and the runtime offers none of its settings.
   */
  Unavailable = "Unavailable"
}

/**
 * How a runtime asked to stop by `desktop.stop` treats work in progress.
 */
export declare enum StopPolicy {
  /**
   * Stop only when no work is in progress; otherwise answer with a
   * `Conflict` failure whose details are the running work.
   */
  IfIdle = "IfIdle",

  /**
   * Stop the work in progress, then stop.
   */
  StopWork = "StopWork"
}

/**
 * How a `desktop.quit` ended when the main process did not stay open.
 */
export declare enum QuitResult {
  /**
   * The main process saved and quit, as its Quit Noldova Desktop Sample does.
   */
  Quit = "Quit",

  /**
   * No main process was connected to the runtime, so nothing quit.
   */
  NoMainProcess = "NoMainProcess"
}

/**
 * A main process's answer to `desktop.quitting` when it stays open. A main process that
 * quits sends none: the runtime counts its accepted `desktop.stop` as its
 * answer, since that stop can end the runtime at once.
 */
export declare enum QuitAnswer {
  /**
   * The person kept Noldova Desktop Sample open when it asked about the work in progress.
   */
  Stayed = "Stayed",

  /**
   * A window part's save failed, so Noldova Desktop Sample stayed open.
   */
  SaveFailed = "SaveFailed",

  /**
   * A document the person kept open, when it asked whether it may close, kept Noldova Desktop Sample open; nothing saved.
   */
  KeptOpen = "KeptOpen",

  /**
   * A window with unsaved text didn't answer in time and stayed open, as the person chose Keep open or the question couldn't be answered.
   */
  KeptUnsavedText = "KeptUnsavedText"
}

/**
 * What the runtime asks the main process to do with this machine's secret store, in a `SecretCommand`.
 */
export declare enum SecretAction {
  /**
   * Name this machine's device; the command carries no value, and the answer's value is the device's id.
   */
  Device = "Device",

  /**
   * Encrypt the command's value; the answer's value is the ciphertext, in base64.
   */
  Encrypt = "Encrypt",

  /**
   * Decrypt the command's value, a ciphertext in base64 that `Encrypt` gave on this machine; the answer's value is the secret.
   */
  Decrypt = "Decrypt"
}

/**
 * Why the main process couldn't answer a `SecretCommand`.
 */
export declare enum SecretFailureKind {
  /**
   * The main process has no device identity to give.
   */
  NoDevice = "NoDevice",

  /**
   * This machine has no secret store that protects a value, such as Linux without a keyring, so nothing is encrypted or decrypted.
   */
  Unprotected = "Unprotected",

  /**
   * This machine's store can't decrypt the value, such as when its key changed since the value was saved.
   */
  Undecryptable = "Undecryptable"
}

/**
 * Why the main process didn't move the item of a `TrashCommand` to the system's trash.
 */
export declare enum TrashFailureKind {
  /**
   * The item, or its folder, isn't there.
   */
  Missing = "Missing",

  /**
   * The folder isn't a real folder's own absolute path, such as one behind a link, or the name isn't a single name on this system.
   */
  Unsafe = "Unsafe",

  /**
   * The system didn't take the item, such as on a drive without a trash, and nothing was deleted instead.
   */
  Refused = "Refused"
}

/**
 * Why a module's secret call failed, which `SecretFailures.reasonOf` reads from the call's `Unavailable` failure, so a
 * module can tell the person what to do without reading the message.
 */
export declare enum SecretFailureReason {
  /**
   * The app's main process isn't connected to the runtime, because it hasn't connected yet or has gone; the call
   * works once it connects.
   */
  NotConnected = "NotConnected",

  /**
   * The app's main process has no device identity, so no value can be kept for this machine.
   */
  NoDevice = "NoDevice",

  /**
   * This machine has no secret store that protects a value, such as Linux without a keyring; a save keeps nothing,
   * and a read gives nothing back.
   */
  Unprotected = "Unprotected",

  /**
   * This machine's store can't decrypt the saved value, such as when its key changed since the value was saved; the
   * module saves the value again.
   */
  Undecryptable = "Undecryptable"
}

/**
 * The kind of value a setting holds.
 */
export declare enum SettingKind {
  /**
   * `true` or `false`.
   */
  Boolean = "Boolean",

  /**
   * One of a list of named options, held as the option's value.
   */
  Choice = "Choice",

  /**
   * A number from a minimum to a maximum, in whole steps from the minimum.
   */
  Number = "Number",

  /**
   * A string up to a maximum length.
   */
  Text = "Text",

  /**
   * A list of distinct module ids.
   */
  Modules = "Modules",

  /**
   * The person's key bindings: an object from a command's name to the key
   * bound to it, or to `null` when the person removed the command's key.
   * Each key is one `KeyChord.canBind` accepts for its command. Only the
   * shell's `desktop.keyBindings` has this kind.
   */
  KeyBindings = "KeyBindings",

  /**
   * A list of distinct spelling language tags, such as `en-US`, each two or
   * three lowercase letters followed by any number of hyphenated parts of
   * up to eight letters or digits. The window offers the languages whose
   * dictionaries ship with the main process. Only the shell's
   * `desktop.spellCheckLanguages` has this kind.
   */
  Languages = "Languages",

  /**
   * A button that runs a command, such as one that opens a module's own
   * document. It holds no value: its default and only accepted value is
   * `null`, so nothing is stored.
   */
  Action = "Action",

  /**
   * An ordered list of non-blank strings, each up to a length, such as
   * file patterns or folders. Its row lists the items, with Add item, and
   * Edit and Remove for each; its module may check each item, and may
   * name separators that split a value stored as one line of text, as a
   * text setting turned into a list leaves it, into the list's items.
   */
  List = "List"
}

/**
 * What an app must have for a module's setting, or one option of it, to
 * show in Settings.
 */
export declare enum SettingCondition {
  /**
   * The app names a permissions module, in its root `package.json`'s
   * `desktop.product.permissionsModule`.
   */
  PermissionsModule = "PermissionsModule",
  /**
   * The app names no browser module in its root `package.json`'s
   * `desktop.product.browserModule`, so it isn't a web browser itself.
   */
  NoBrowserModule = "NoBrowserModule",
  /**
   * The app names a browser module in its root `package.json`'s
   * `desktop.product.browserModule`, so it is a web browser itself.
   */
  BrowserModule = "BrowserModule",
  /**
   * The app names the setting in its root `package.json`'s
   * `desktop.settingDefaults`, such as an app that wants a module's new
   * feature. Only a whole setting may have it; the build refuses it on an
   * option.
   */
  SettingDefault = "SettingDefault"
}

/**
 * Where a setting's value is kept.
 */
export declare enum SettingLocality {
  /**
   * One value for each device, never carried to another device.
   */
  Device = "Device",

  /**
   * One value for the data directory, which a later synchronization may
   * carry to other devices.
   */
  Shared = "Shared"
}

/**
 * An edit the window asks the main process to run on its focused contents.
 */
export declare enum EditAction {
  /**
   * Undoes the last edit.
   */
  Undo = "Undo",

  /**
   * Redoes the last undone edit.
   */
  Redo = "Redo",

  /**
   * Cuts the selection to the clipboard.
   */
  Cut = "Cut",

  /**
   * Copies the selection to the clipboard.
   */
  Copy = "Copy",

  /**
   * Pastes the clipboard.
   */
  Paste = "Paste",

  /**
   * Selects all of the focused field or page.
   */
  SelectAll = "SelectAll"
}

/**
 * A window action the window asks the main process to run on its own window.
 */
export declare enum WindowAction {
  /**
   * Minimizes the window.
   */
  Minimize = "Minimize",

  /**
   * Maximizes the window, or restores it while it is maximized.
   */
  ToggleMaximized = "ToggleMaximized",

  /**
   * Closes the window.
   */
  Close = "Close",

  /**
   * Opens another window of the app, with an empty workspace, at the window's
   * size and shifted down and right of it.
   */
  NewWindow = "NewWindow",

  /**
   * Quits the app as its Quit does, asking first about work that still runs
   * and unsaved text.
   */
  Quit = "Quit"
}

/**
 * What a module's web view filter answers for one request.
 */
export declare enum WebViewVerdict {
  /**
   * The request goes on.
   */
  Allow = "Allow",

  /**
   * The request fails in the page as the engine's `ERR_BLOCKED_BY_CLIENT`.
   */
  Block = "Block"
}

/**
 * Whether a profile's pages may use cookies of sites other than their own, in a `WebViewPrivacy`.
 */
export declare enum WebViewThirdPartyCookies {
  /**
   * The engine's default: a third party's cookies are sent and kept.
   */
  Allow = "Allow",

  /**
   * No third party's cookie is sent, kept or given to a script.
   */
  Block = "Block"
}

/**
 * What a web view's page can ask the person for.
 */
export declare enum WebViewPermission {
  /**
   * Seeing through the camera.
   */
  Camera = "Camera",

  /**
   * Hearing through the microphone.
   */
  Microphone = "Microphone",

  /**
   * Reading what the person copied.
   */
  ClipboardRead = "ClipboardRead",

  /**
   * Starting its sound by itself, before the person pressed anything in it; no page asks for it, and while it is `Ask`, the host allows it on the sites the person played sound on.
   */
  Autoplay = "Autoplay"
}

/**
 * The person's answer to a `PermissionRequested` event.
 */
export declare enum WebViewPermissionAnswer {
  /**
   * Allows it until the page leaves the site or the view closes, and remembers nothing.
   */
  AllowOnce = "AllowOnce",

  /**
   * Allows it and remembers that for the site.
   */
  Allow = "Allow",

  /**
   * Refuses it and remembers that for the site.
   */
  Block = "Block",

  /**
   * Refuses it this time and remembers nothing; the site can ask again after the person's next press in the page.
   */
  Dismiss = "Dismiss"
}

/**
 * Why the certificate of a site isn't trusted, as a `LoadFailed` event of a web
 * view names it.
 */
export declare enum WebViewCertificateProblem {
  /**
   * Nobody this computer trusts signed the certificate, as on many routers and
   * printers.
   */
  Untrusted = "Untrusted",

  /**
   * The certificate is no longer valid, or not yet.
   */
  Expired = "Expired",

  /**
   * The certificate is for another name.
   */
  WrongName = "WrongName",

  /**
   * Something else is wrong with it, such as a signature that is too weak, or a
   * certificate that was withdrawn.
   */
  Other = "Other"
}

/**
 * Where the developer tools of a web view stand.
 */
export declare enum WebViewToolsDock {
  /**
   * Below the page, in the view.
   */
  Bottom = "Bottom",

  /**
   * Beside the page on its left, in the view.
   */
  Left = "Left",

  /**
   * Beside the page on its right, in the view.
   */
  Right = "Right",

  /**
   * In a window of their own.
   */
  Window = "Window"
}

/**
 * What a web view answers when its module asks it to sleep: that it sleeps, or the first reason found to stay awake.
 */
export declare enum WebViewSleepAnswer {
  /**
   * The page has ended and the view is closed; opening it again with the same `sessionKey` brings it back.
   */
  Asleep = "Asleep",

  /**
   * The view shows in a window.
   */
  Shown = "Shown",

  /**
   * The view was opened without a `sessionKey`, so nothing could bring it back.
   */
  NoSession = "NoSession",

  /**
   * The view has no page yet, or the page or a part of it still loads.
   */
  NoPage = "NoPage",

  /**
   * The page plays sound.
   */
  Sound = "Sound",

  /**
   * A video of the page is in the small window that floats on the screen, also a silent or a paused one.
   */
  PictureInPicture = "PictureInPicture",

  /**
   * The page was allowed to use the camera or the microphone.
   */
  DevicesInUse = "DevicesInUse",

  /**
   * The page still sends something, such as an upload.
   */
  Sending = "Sending",

  /**
   * A pop-up of the page is open.
   */
  PopUp = "PopUp",

  /**
   * A question of the page waits for the person, such as a box, a permission or where to save a download.
   */
  Question = "Question",

  /**
   * The page's developer tools are open.
   */
  DeveloperTools = "DeveloperTools",

  /**
   * The person changed a PDF and hasn't saved it.
   */
  UnsavedPdf = "UnsavedPdf",

  /**
   * A field or an editable area of the page holds text that was typed there, or a file field a chosen file.
   */
  TypedText = "TypedText",

  /**
   * The view shows a file of this computer, which has to be chosen again in another window. Only a move to another window has this reason.
   */
  SavedPage = "SavedPage",

  /**
   * The page asks before it closes. The person saw no question.
   */
  RefusesToClose = "RefusesToClose",

  /**
   * The page changed, was used or didn't answer in time while it was checked.
   */
  Unclear = "Unclear"
}

/**
 * What a module can clear of a profile by itself.
 */
export declare enum WebViewDataKind {
  /**
   * What the sites saved: the cookies, the storage, the cache and the sessions the host keeps for a restart.
   */
  SiteData = "SiteData",

  /**
   * What the person chose for the sites' permissions, such as the camera, with an `AllowOnce` that still counts and the questions that are open.
   */
  Permissions = "Permissions",

  /**
   * The sites' pictures, scripts and other files in the profile's HTTP cache and the engine's compiled copies of the scripts, which go with `SiteData` too.
   */
  SavedFiles = "SavedFiles"
}

/**
 * What the person chose for a site's permission.
 */
export declare enum WebViewPermissionSetting {
  /**
   * The site has to ask; the default.
   */
  Ask = "Ask",

  /**
   * The site gets it without a question.
   */
  Allow = "Allow",

  /**
   * The site is refused without a question.
   */
  Block = "Block"
}

/**
 * How much of a page's address a profile's requests tell another origin, in a `WebViewPrivacy`.
 */
export declare enum WebViewReferrer {
  /**
   * What the page's own referrer policy says.
   */
  Default = "Default",

  /**
   * At most the page's origin, whatever the page's policy says, and nothing from a secure page to an insecure address.
   */
  OriginAcrossOrigins = "OriginAcrossOrigins"
}

/**
 * What a web view's page asks a request for, in a `WebViewRequest`.
 */
export declare enum WebViewResourceType {
  /**
   * The view's own page, which only a filter that declares `pages` is asked about.
   */
  Page = "Page",

  /**
   * A frame's document.
   */
  SubFrame = "SubFrame",

  /**
   * A stylesheet.
   */
  Stylesheet = "Stylesheet",

  /**
   * A script.
   */
  Script = "Script",

  /**
   * An image.
   */
  Image = "Image",

  /**
   * A font.
   */
  Font = "Font",

  /**
   * A plugin's content.
   */
  Object = "Object",

  /**
   * A `fetch` or an `XMLHttpRequest`.
   */
  Xhr = "Xhr",

  /**
   * A beacon or a link's ping.
   */
  Ping = "Ping",

  /**
   * A content security policy report.
   */
  CspReport = "CspReport",

  /**
   * Audio or video.
   */
  Media = "Media",

  /**
   * A web socket.
   */
  WebSocket = "WebSocket",

  /**
   * Anything else.
   */
  Other = "Other"
}

/**
 * What a runtime part asks of its module's web views in a `WebViewCommand`.
 */
export declare enum WebViewAction {
  /**
   * Lists the module's open views; it names no view and takes no value.
   */
  List = "List",

  /**
   * Loads an address in the view, after the origin check; its value is the address.
   */
  Navigate = "Navigate",

  /**
   * Goes back in the view's history.
   */
  Back = "Back",

  /**
   * Goes forward in the view's history.
   */
  Forward = "Forward",

  /**
   * Reloads the view's page.
   */
  Reload = "Reload",

  /**
   * Stops the view's loading.
   */
  Stop = "Stop",

  /**
   * Sets the origins the view may load; its value is the origins.
   */
  SetAllowedOrigins = "SetAllowedOrigins",

  /**
   * Sets the explicit origins and enables public HTTP(S) page navigation for this view.
   */
  SetPublicNavigation = "SetPublicNavigation",

  /**
   * Clears a profile's cookies, storage and cache; it names no view, and its value is the profile key.
   */
  ClearProfile = "ClearProfile",

  /**
   * Sends the view a debugging call the module declares; its value holds `method`, `params` and `timeoutMilliseconds`.
   */
  Send = "Send",

  /**
   * Marks whether an agent controls the view, which keeps it painted while hidden; its value is a boolean.
   */
  SetControlled = "SetControlled",

  /**
   * Makes the view's page leave full screen; it has no value, and does nothing for a page that isn't full screen.
   */
  LeaveFullScreen = "LeaveFullScreen",

  /**
   * Turns the module's filter on or off for the view; its value is a boolean.
   */
  SetFiltered = "SetFiltered",

  /**
   * Sets a profile's privacy settings; it names no view, and its value holds `profileKey` and `privacy`.
   */
  SetPrivacy = "SetPrivacy",

  /**
   * Clears what one site stored in a profile; it names no view, and its value holds `profileKey` and `origin`.
   */
  ClearSiteData = "ClearSiteData",

  /**
   * Asks which of the sites it names still store something in a profile; it names no view, its value holds `profileKey` and `origins`, 1 to 100 of them, and its answer is those of the origins that do.
   */
  FindStoredSites = "FindStoredSites",

  /**
   * Takes entries out of the sessions the main process keeps on the disk for a profile's views; it names no view, and its value is a profile key, which takes all of them, or
   * holds `profileKey` and `entries`, an object of `hosts` and `addresses`, 1 to 100 of them together.
   */
  RemoveKeptEntries = "RemoveKeptEntries",

  /**
   * Says whether the view may download files; its value is a `WebViewDownloadPermit`, and the stricter of it and the window part's choice holds.
   */
  SetDownloads = "SetDownloads"
}

/**
 * The kinds of a web view's event.
 */
export declare enum WebViewEventKind {
  /**
   * The view opened; its details are its `pane` and its `profileKey`.
   */
  Opened = "Opened",

  /**
   * The view closed.
   */
  Closed = "Closed",

  /**
   * The view's `address`, `title`, `isLoading`, `canGoBack` or `canGoForward` changed; its details hold all five, and `isPdfHidden`, true, while its
   * page is a PDF that stays empty since an agent controlled the view as it loaded.
   * `load` names the load the shown page came from: the number of the {@link WebViewNavigation.load} that started it, redirects included, or
   * `null` when the page before it, or anything else than a call, started it. A page that changes its address without a load keeps the number,
   * and the details have no `load` while the view doesn't know it, which is never the same as `null`.
   * `isUntrusted` is `true` while the address is one of a site that the person opened though its certificate isn't trusted, until the app ends;
   * show such a page as not secure.
   */
  State = "State",

  /**
   * A load failed; its details are the `address`, the engine's `code` and its `description`.
   *
   * In an app without agents, a page that failed since its site's certificate isn't trusted also has `certificate`, a `WebViewCertificateProblem`,
   * and `isStrict`, `true` when the site itself tells browsers to refuse such a certificate, or when the engine couldn't tell whether it does. `id` is
   * there only when the person may open the page anyway, so offer that by `id`, never by `isStrict`: hand it to the view handle's `openUntrustedAsync`
   * once they chose to.
   */
  LoadFailed = "LoadFailed",

  /**
   * The origin check refused a navigation of the view's main frame; its details are the `address`, its `origin`, `isRedirect`, `fromPress` and, only for an address the
   * view may open whose name wasn't found or leads to this computer or its network, `isUnreachable`, `true`; `isProxied`, `true`, comes with it
   * only for a name of the local network the person opened that would be asked for through a proxy. `isAppPort`, `true`, comes only in an
   * app without agents, for a name or this computer's own address on a port the app uses itself.
   * `isOnNetwork` comes with `isUnreachable` when the exact network origin needs approval.
   * `fromPress` is `true` only for the navigation that is a link's own activation by the person's press: their click on an `a[href]` or `area[href]`
   * in the main frame, whose default the page didn't prevent, to that link's address, within 5 seconds of their own press, read from the same
   * record as `NewWindowRequested.fromLink`; a script's navigation, even right after the person's click on something else, a form, a second
   * navigation for the same click, a redirect and relayed input get `false`.
   * An event without it is accepted until 0.1.0, read as `false`.
   */
  NavigationRefused = "NavigationRefused",

  /**
   * The person activated a same-tab link that starts a permitted main-frame document navigation, in public mode and in a view that keeps to its allowed origins.
   * In-page navigation, including fragment jumps and links handled with `intercept()`, raises no event.
   * The sole detail is the clicked `address`. A module decides what this grants.
   * Never treat the event as proof that the site was visited or apply it to a forwarding destination.
   */
  LinkPressed = "LinkPressed",

  /**
   * The person clicked, tapped or pressed a key in the page, or in one of its frames, for the first time since the page loaded; its details are the `origin` of the page itself and, only for a page in the view's pop-up, `isPopUp`, `true`.
   * Only a module whose `webViews.json` declares `privacy.siteUse` gets it, and only its runtime part.
   * Input the runtime part sends and events a page's script makes never raise it.
   */
  PageUsed = "PageUsed",

  /**
   * The origin check refused a navigation inside one of the page's frames, and the host shows its own refused page in that frame; its details are the `address`, its `origin`, `isRedirect` and `frameId`, a positive whole number that names the frame for as long as it exists in the view and is never used again.
   * It isn't the page's own refusal: the page stays where it is, and `NavigationRefused` stays the main frame's alone.
   * A module built before this kind ignores it, as it ignores any kind it doesn't know, so it never takes a frame's refusal for the page's.
   */
  FrameNavigationRefused = "FrameNavigationRefused",

  /**
   * The view's pop-up moved on to a page of a site the view doesn't allow, so the host refused that page and closed the pop-up; its sole detail is the refused page's `origin`, never its address.
   * Only the window part of the view's module gets it; the module must keep the site out of what a tool answers.
   * A module built before this kind ignores it, as it ignores any kind it doesn't know.
   */
  PopUpRefused = "PopUpRefused",

  /**
   * The view's page stopped; the view stays empty, and sends no `State`, until it is navigated again.
   */
  Crashed = "Crashed",

  /**
   * The view's profile was cleared; its details are the `profileKey`.
   */
  ProfileCleared = "ProfileCleared",

  /**
   * The host refused something without asking; its details are the `request`, `download`, `newWindow`, `permission`,
   * `systemPermission`, `fileChooser`, `droppedFolder`, `folderWithoutSite`, `authentication`, `certificate`,
   * `nestedView`, `print`, `box` or `appMissing`, for a link that no app on the computer opens, and the `origin` that asked.
   */
  RequestRefused = "RequestRefused",

  /**
   * A page asks for permissions the module declares in `webViews.json` and the person hasn't decided on; its details are the question's `id`, the site's `origin`, the `permissions` asked for together, `fromPress`, whether the person pressed in the page just before, and `canRemember`, whether an `Allow` is kept for the site: not in a page an agent has controlled, where it holds for this request only.
   * Only the window part of the view's module gets it, and answers with `answerPermissionAsync` while the question is open; the page waits for the answer, and leaving the page ends the question.
   * A module built before this kind ignores it, as it ignores any kind it doesn't know.
   */
  PermissionRequested = "PermissionRequested",

  /**
   * A question ended without the module's answer, since the page left, stopped or closed, an agent took the view, or the person set a permission the page asks for to `Ask` or `Block` elsewhere or forgot it, so the module takes it away; its sole detail is the question's `id`.
   * Only the window part of the view's module gets it.
   */
  PermissionSettled = "PermissionSettled",

  /**
   * A press of the person's on a link of another app asks whether the site may open that app; its details are the question's `id`, the site's `origin`, the link's `scheme` without its colon,
   * and the `app` the system opens for it. It asks each time, and nothing is kept.
   * The host opens nothing until the module answers. Only the window part of the view's module gets it, and a module built before this kind ignores it.
   */
  AppLinkRequested = "AppLinkRequested",

  /**
   * The question of an {@link WebViewEventKind.AppLinkRequested} ended without the module's answer, since the page left, stopped or closed, an agent took the view, or another link asked, so the module takes it away;
   * its sole detail is the question's `id`. Only the window part of the view's module gets it.
   */
  AppLinkSettled = "AppLinkSettled",

  /**
   * In an app without agents, a site or the person's network proxy asks for a name and password before it answers. Its details are the question's `id`, the `host` that asks, a site's with its port unless
   * that is the usual one and a proxy's always with its port, `isProxy`, `isSecure`, `true` only for a site at an `https:` address whose certificate is trusted, and `isRetry`, `true` when the last name and password weren't accepted.
   * For a proxy `isSecure` is always `false`, which means that the host can't tell, not that the way to it is open.
   * The request waits until the module answers with the view handle's `answerSignInAsync`. Only the window part of the view's module gets it, when `webViews.json` has `signIns`.
   */
  SignInRequested = "SignInRequested",

  /**
   * The question of a {@link WebViewEventKind.SignInRequested} ended without the module's answer, so the module takes it away: another load started, the person stopped the page, the page's own load ended or asks itself, an agent took control, the profile's
   * `SiteData` was cleared or the view closed;
   * its sole detail is the question's `id`. Only the window part of the view's module gets it.
   */
  SignInSettled = "SignInSettled",

  /**
   * The view's page started or stopped playing sound, or the module muted the view or let it be heard again. Its details are `isPlaying`, which stays `true` through a pause shorter than two seconds
   * and is `false` for sound the host silences by its own rules, and `isMuted`, whether the module muted the view. Only the window part of the view's module gets it.
   */
  SoundChanged = "SoundChanged",

  /**
   * A page got what the person allowed earlier, without a question; its details are the site's `origin` and the `permissions` the page got together.
   */
  PermissionUsed = "PermissionUsed",

  /**
   * The camera or the microphone a page was let use has ended, since the person took one of them back; its details are the site's `origin` and the `permissions` the page had.
   * The host then loads the page again. Only the window part of the view's module gets it.
   */
  DevicesEnded = "DevicesEnded",

  /**
   * A page got the files or the folder the person chose or dropped on it; its only detail is the page's `origin`, never which files or how many.
   */
  FilesGiven = "FilesGiven",

  /**
   * A link or a script in the view asked for a new window, and the module's
   * `webViews.json` takes such requests; the host opens no window. Its details
   * are the `address`, `hadRecentInput`, whether the person's own key, mouse or
   * touch input reached the view in the last 5 seconds, relayed input aside,
   * the `origin` of the referrer, or `null` when the engine sends none, and
   * the `disposition` the engine gives the request: `background-tab` for the
   * person's middle or Ctrl or Cmd click on a link, `foreground-tab` for a
   * link's `target="_blank"` or a script's plain `window.open`, `new-window`
   * for a `window.open` that asks for a popup or a Shift click, and `default`
   * or `other` otherwise. The host always sends it; an event without it, such
   * as one a module's tests build, is accepted until 0.1.0. The engine takes
   * the disposition from the event the page is handling, so a page's own
   * `click` or `auxclick` handler running during the person's middle or Ctrl or
   * Cmd click gets `background-tab` for each `window.open` it makes. Last,
   * `fromPress`: `true` for the request that uses up the view's one
   * activation, which each real press of the person's own mouse button, key
   * or touch in the view renews for 5 seconds, as a browser's popup rule does,
   * and `false` for every other request, the second from the same press
   * included; presses don't add up, Escape and a modifier key alone give
   * none, and relayed input never counts. An event without it is accepted
   * until 0.1.0.
   * `fromLink`: `true` only for the request that is a link's own activation
   * by the person's press: a click, a Ctrl or Cmd click or a middle click of
   * the person's on an `a[href]` or `area[href]` in the main frame, whose
   * default the page didn't prevent, to the link's own address, within 5
   * seconds of the person's press with no relayed press since. A page's
   * `window.open`, in any handler of that press, gets `false`, even to the
   * link's address once the page prevented the link's default, and so do a
   * link in a frame, a form and a second request for the same click. It can
   * be `true` when a handler's request took `fromPress` first. An event
   * without it is accepted until 0.1.0, read as `false`.
   * `linkPress` names a verified press for the first navigation in a new tab.
   * Pass it once with the exact address and origin, including a null origin.
   * It expires one minute after the press. Never save it or pass it on a retry.
   * `form`: names what the page sends with the request, for the module to hand
   * back when it opens that address in another view: the user name and password
   * in the address, in an app without agents, and the form for an address on
   * this computer or its network, without files and of at most 1 MB; absent
   * when there is neither.
   */
  NewWindowRequested = "NewWindowRequested",

  /**
   * A debugging event the module declares; its details are its `method`, its `params` and `isCut`.
   */
  Protocol = "Protocol",

  /**
   * The view's backlog overflowed and dropped its oldest events; its details are the `count` dropped.
   */
  Dropped = "Dropped",

  /**
   * The person pressed a key the module declares in the view; its details are the key's `name`. Only the window part gets it.
   */
  Key = "Key",
  /** A watched key went down or up outside a text field: its `name` and `isDown`. */
  WatchedKey = "WatchedKey",

  /**
   * The person asked for the page before or after with the mouse's side buttons, a swipe or the history keys, in the pane of a view whose module
   * declares `history`; its details are the `action`, `Back` or `Forward`. Nothing has moved yet: the pane moves the view. Only the window part gets it.
   */
  History = "History",

  /**
   * The view's zoom changed, by the window part's call, the person's keys or the mouse wheel, or because the zooms the window part gave the view
   * have another one for the host of a page that came; its details are the `factor`, 1 for 100%, and `bySite`, true for that last one and absent
   * for the others. A step by the person's key or wheel at 25% or 500%, which changes nothing, raises it again with the same `factor`. Only the window
   * part gets it.
   */
  Zoom = "Zoom",

  /**
   * A search in the view's page finished; its details are the number of `matches` and the 1-based `active` one, 0 when none. Only the window part gets it.
   */
  Found = "Found",

  /**
   * The page's icon changed; its details are the `image`, a `data:image/png` URL of at most 64 by 64 pixels and 16 KB, or null when the page has none or it can't be read. Only the window part gets it.
   */
  Favicon = "Favicon",

  /**
   * The runtime part marked whether an agent controls the view; its details are `isControlled`. Only the window part gets it.
   */
  Controlled = "Controlled",

  /**
   * The view's page went full screen, filling the window and the display, or left it; its details are `isFullScreen`
   * and the page's `origin`, null for a page without one.
   */
  FullScreen = "FullScreen",

  /**
   * A download the view started changed; its details are the `download`, a `WebViewDownload`'s wire form. It is sent at once for every change of state,
   * and at most four times a second for progress, and keeps coming after the view closed. Only the window part gets it.
   */
  Download = "Download",

  /**
   * How many downloads the view started now run changed; its details are `running`, a count that leaves out those waiting for the person.
   * It keeps coming after the view closed, and comes again for each view
   * with running downloads when the runtime asks for the module's views. Only the runtime part gets it.
   */
  DownloadsRunning = "DownloadsRunning",

  /**
   * The person asked for a context menu in the view, with a right click or the keyboard, and the page didn't take it for a menu of its own;
   * its details are the `menu`, a `WebViewContextMenu`'s wire form. Only the window part gets it.
   */
  ContextMenu = "ContextMenu",

  /**
   * The view's developer tools opened or closed, also when the person closed their window; its details are `isOpen`
   * and, while they are open, `dock`, a `WebViewToolsDock`, and `share`, the part of the view they take when docked. It comes again when they move to another place. Only the window part gets it.
   */
  DeveloperTools = "DeveloperTools",

  /**
   * A video of the view's page, also one in a frame, moved into the small picture in picture window or left it. Its details are `isOpen`,
   * and `isAskedBack`: whether the person asked for the page back, so the module shows the view and the window comes forward by itself.
   * The engine doesn't say so, so it is a guess from the video: true when it plays on or when nothing certain can be said, such as for a paused one,
   * false when leaving paused it or it has ended. The small window's minimize button closes it and lets the video play on, so that counts as asked back too.
   */
  PictureInPicture = "PictureInPicture",

  /**
   * A page or a frame in it waits for the person's security key, which the engine shows nothing of on macOS and Linux; its details are the request's `id`, the page's `origin`,
   * `frameOrigin`, the site that asks when it is another one, such as a frame's, or `null`, and `accounts`, each a {@link WebViewKeyAccount}: empty while the page waits for the key, and
   * sent again with the same `id` and the accounts when the key holds several for the site, so the person picks one.
   * It isn't sent again for a pop-up's request: the pop-up asks for the account itself, in the system's message box over its own window.
   * Only the window part of the view's module gets it, when `webViews.json` has `securityKeys`, and answers with `answerSecurityKeyAsync`.
   */
  SecurityKeyRequested = "SecurityKeyRequested",

  /**
   * A security key request ended without the module's answer, since the key answered, the page gave up, left or closed, or an agent took the view, so the module takes its notice away; its sole detail is the request's `id`.
   * Only the window part of the view's module gets it.
   */
  SecurityKeySettled = "SecurityKeySettled"
}

/**
 * What kind of media a web view's context menu opened on.
 */
export declare enum WebViewMenuMedia {
  /**
   * An image.
   */
  Image = "Image",

  /**
   * A video.
   */
  Video = "Video",

  /**
   * A sound player.
   */
  Audio = "Audio",

  /**
   * A canvas.
   */
  Canvas = "Canvas",

  /**
   * A file the engine shows itself.
   */
  File = "File",

  /**
   * A plugin.
   */
  Plugin = "Plugin"
}

/**
 * What a web view's context menu can do in its page. The host offers in each menu the ones that apply where it opened, and runs no other.
 */
export declare enum WebViewMenuAction {
  /**
   * Undoes the last edit of the focused field.
   */
  Undo = "Undo",

  /**
   * Redoes the last edit undone.
   */
  Redo = "Redo",

  /**
   * Cuts the selection of the focused field.
   */
  Cut = "Cut",

  /**
   * Copies the selection.
   */
  Copy = "Copy",

  /**
   * Pastes the clipboard into the focused field.
   */
  Paste = "Paste",

  /**
   * Pastes the clipboard as plain text, in a field that takes styled text.
   */
  PasteAndMatchStyle = "PasteAndMatchStyle",

  /**
   * Deletes the selection of the focused field.
   */
  Delete = "Delete",

  /**
   * Selects everything in the focused field, or in the page.
   */
  SelectAll = "SelectAll",

  /**
   * Replaces the misspelled word with one of the menu's suggestions, which the call names.
   */
  ReplaceMisspelling = "ReplaceMisspelling",

  /**
   * Adds the misspelled word to the dictionary of the view's profile.
   */
  AddToDictionary = "AddToDictionary",

  /**
   * Saves the image in a file whose name and folder the person chooses, as a download of the view.
   */
  SaveImage = "SaveImage",

  /**
   * Copies the image or canvas.
   */
  CopyImage = "CopyImage",

  /**
   * Plays the paused video or sound.
   */
  PlayMedia = "PlayMedia",

  /**
   * Pauses the playing video or sound.
   */
  PauseMedia = "PauseMedia",

  /**
   * Mutes the video or sound.
   */
  MuteMedia = "MuteMedia",

  /**
   * Unmutes the video or sound.
   */
  UnmuteMedia = "UnmuteMedia",

  /**
   * Plays the video or sound again each time it ends.
   */
  LoopMedia = "LoopMedia",

  /**
   * Lets the video or sound stop at its end.
   */
  StopLoopingMedia = "StopLoopingMedia",

  /**
   * Shows the engine's controls on the video or sound.
   */
  ShowMediaControls = "ShowMediaControls",

  /**
   * Hides the engine's controls on the video or sound.
   */
  HideMediaControls = "HideMediaControls",

  /**
   * Moves the video into the engine's small window, which stays above other programs.
   */
  OpenPictureInPicture = "OpenPictureInPicture",

  /**
   * Opens the developer tools on the element at the point; offered only for a view opened to allow it.
   */
  Inspect = "Inspect"
}

/**
 * What a web view does with a download its page starts, as the module chose when it opened the view.
 */
export declare enum WebViewDownloads {
  /**
   * Refuses it and sends `RequestRefused` with `download`; the default.
   */
  Refuse = "Refuse",

  /**
   * Shows the save dialog for each file, in the Downloads folder with the page's file name; a dismissed dialog cancels it.
   */
  Ask = "Ask",

  /**
   * Saves it in the person's Downloads folder without asking; a taken name gets ` (1)`, ` (2)` and so on.
   */
  ToDownloads = "ToDownloads"
}

/**
 * Whether a view's page may download files, as the module's runtime part decides beside the window part's choice; the stricter of the two holds.
 */
export declare enum WebViewDownloadPermit {
  /**
   * Refuses each download, whoever pressed, and cancels one that waits for the person; one already running goes on.
   */
  Refuse = "Refuse",

  /**
   * Makes each download wait for the person until the view shows its next page, and allows them from then on.
   */
  Wait = "Wait",

  /**
   * Leaves it to the window part's choice.
   */
  Allow = "Allow"
}

/**
 * What made a download fail.
 */
export declare enum WebViewDownloadFailure {
  /**
   * The disk is full, as its free space showed when the download stopped.
   */
  DiskFull = "DiskFull",

  /**
   * The file couldn't be saved in its folder.
   */
  NotSaved = "NotSaved",

  /**
   * The file is whole but couldn't be moved into its folder, so it stays in the download's own one, where its path points.
   */
  Kept = "Kept",

  /**
   * It stopped for any other reason, such as a lost connection; the engine doesn't say which.
   */
  Stopped = "Stopped"
}

/**
 * Where a download stands.
 */
export declare enum WebViewDownloadState {
  /**
   * It waits until the module allows or cancels it.
   */
  Waiting = "Waiting",

  /**
   * It is receiving bytes.
   */
  Progressing = "Progressing",

  /**
   * It is paused, by the module, or by itself when it carries a failure; it goes on once it is resumed, if it can be.
   */
  Paused = "Paused",

  /**
   * It finished and its file is at its path.
   */
  Completed = "Completed",

  /**
   * It was cancelled, by the module, the dismissed dialog or the app quitting, and its partial file is removed.
   */
  Cancelled = "Cancelled",

  /**
   * It stopped with an error; it carries the reason.
   */
  Failed = "Failed"
}

/**
 * What the window part asks of one of its downloads.
 */
export declare enum WebViewDownloadAction {
  /**
   * Pauses a download that is progressing.
   */
  Pause = "Pause",

  /**
   * Resumes a paused download that can resume.
   */
  Resume = "Resume",

  /**
   * Cancels a download that is waiting, progressing or paused.
   */
  Cancel = "Cancel",

  /**
   * Opens a completed download's file with the system's app for it.
   */
  Open = "Open",

  /**
   * Shows a completed download's file, or the kept one of a download that failed as `Kept`, in the system's file manager.
   */
  ShowInFolder = "ShowInFolder",

  /**
   * Lets a waiting download go on; with `Ask`, the save dialog comes first.
   */
  Allow = "Allow",

  /**
   * Takes an ended download off the list; it deletes no file.
   */
  Remove = "Remove"
}

/**
 * Why a call on a web view failed.
 */
export declare enum WebViewFailureKind {
  /**
   * The view is unknown, or belongs to another module.
   */
  NotOwned = "NotOwned",

  /**
   * The module doesn't declare the call, an event or a parameter, or the host refuses it.
   */
  NotAllowed = "NotAllowed",

  /**
   * A key input's keys are one of the app's shortcuts.
   */
  ShortcutRefused = "ShortcutRefused",

  /**
   * The input would paste, copy or cut.
   */
  ClipboardRefused = "ClipboardRefused",

  /**
   * The call's time limit passed.
   */
  TimedOut = "TimedOut",

  /**
   * The reply is over its limit.
   */
  TooLarge = "TooLarge",

  /**
   * The view closed while the call was pending.
   */
  ViewClosed = "ViewClosed",

  /**
   * The view's page stopped while the call was pending.
   */
  Crashed = "Crashed",

  /**
   * The view's profile was cleared while the call was pending.
   */
  ProfileCleared = "ProfileCleared",

  /**
   * The host can't answer, such as while the main process's connection is down, or a view can't be created.
   */
  Unavailable = "Unavailable",

  /**
   * The view's open page was given the camera or the microphone, so no agent gets the view until it loads another page.
   */
  DevicesInUse = "DevicesInUse",

  /**
   * The view shows a PDF with changes the person hasn't saved, so no agent gets the view until they save it or leave it.
   */
  UnsavedPdf = "UnsavedPdf",

  /**
   * The person has paused the page in its developer tools, so it takes no input until they let it go on.
   */
  PagePaused = "PagePaused",

  /**
   * The engine refused the call, with its code and message.
   */
  Protocol = "Protocol",

  /**
   * An agent cannot take control of the person's network page. The failure carries no address.
   */
  NetworkReopenRequired = "NetworkReopenRequired"
}

/**
 * How a view answered a load, a move through its history, a reload or a stop.
 */
export declare enum WebViewNavigationKind {
  /**
   * The view started it.
   */
  Started = "Started",

  /**
   * The origin check refused the address it would load; the answer carries that origin.
   */
  Refused = "Refused",

  /**
   * The view has no history entry that way.
   */
  NoHistory = "NoHistory"
}

/**
 * The abstract base of this package's exceptions; catch it to handle any of
 * them.
 */
export declare abstract class DesktopProtocolException extends Exception {
  /**
   * Initializes the message and the cause for a derived exception.
   *
   * @param message The complete explanation, kept as given.
   * @param options The failure that caused this one, as its `cause`.
   * Omitted, the exception has no cause.
   * @example
   * ```ts
   * import { DesktopProtocolException, ProtocolException } from "@noldova/desktop.protocol";
   *
   * const exception = new ProtocolException(16_777_216);
   * exception instanceof DesktopProtocolException; // true
   * ```
   */
  protected constructor(message: string, options?: ExceptionOptions);
}

/**
 * The exception thrown when a connection's frames break the protocol: a frame
 * over the maximum length, whose message names that length.
 */
export declare class ProtocolException extends DesktopProtocolException {
  /**
   * Why the protocol was broken, the wire code a response carries:
   * always {@link FailureCode.FrameTooLarge}.
   */
  public readonly code: FailureCode;

  /**
   * The maximum length, in characters, that the frame exceeded.
   */
  public readonly maximumFrameLength: number;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param maximumFrameLength The maximum length, in characters, that the
   * frame exceeded.
   * @param options The preceding failure, if any.
   *
   * @example
   * ```ts
   * import { ProtocolException } from "@noldova/desktop.protocol";
   *
   * export const failure: ProtocolException = new ProtocolException(16_777_216);
   * ```
   */
  public constructor(maximumFrameLength: number, options?: ExceptionOptions);
}

/**
 * A method or event name: an owner, a dot and a member, such as
 * `desktop.handshake` or `notes.capture`. The owner is `desktop` for the
 * shell's own names and a module's id for a module's.
 */
export declare class QualifiedName {
  /**
   * The owner: `desktop` or a module id in lowercase kebab-case.
   */
  public readonly owner: string;

  /**
   * The member: a lowercase letter followed by letters and digits.
   */
  public readonly member: string;

  /**
   * The full name, `owner.member`.
   */
  public readonly text: string;

  /**
   * True when the shell owns the name.
   */
  public get isShell(): boolean;

  /**
   * Creates the name.
   *
   * @param owner `desktop` or a module id: lowercase letters and digits in
   * hyphen-separated words, starting with a letter.
   * @param member A lowercase letter followed by letters and digits.
   * @param parameterName The parameter name a rejection reports; `name` by
   * default.
   * @throws ArgumentException synchronously when the owner or member is not
   * valid.
   *
   * @example
   * ```ts
   * import { QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const capture: QualifiedName = new QualifiedName("notes", "capture");
   * ```
   */
  public constructor(owner: string, member: string, parameterName?: string);

  /**
   * Parses `owner.member` text.
   *
   * @param text The name's text.
   * @param parameterName The parameter name a rejection reports; `text` by
   * default.
   * @returns The name.
   * @throws ArgumentException synchronously when the text has no dot or its
   * owner or member is not valid, including a member with another dot.
   *
   * @example
   * ```ts
   * import { QualifiedName } from "@noldova/desktop.protocol";
   *
   * export function readMethod(text: string): QualifiedName {
   *   return QualifiedName.parse(text, "method");
   * }
   * ```
   */
  public static parse(text: string, parameterName?: string): QualifiedName;

  /**
   * Reads `owner.member` text without throwing, for checks that only need to
   * know whether the text is a name.
   *
   * @param text The name's text.
   * @returns The name, or `null` when `parse` would refuse the text.
   *
   * @example
   * ```ts
   * import { QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const isName: boolean = QualifiedName.find("notes.create") !== null;
   * ```
   */
  public static find(text: string): QualifiedName | null;

  /**
   * Compares two names.
   *
   * @param other The other name.
   * @returns True when both have the same text.
   *
   * @example
   * ```ts
   * import { QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const isStop: boolean = QualifiedName.parse("desktop.stop").equals(new QualifiedName("shell", "stop"));
   * ```
   */
  public equals(other: QualifiedName): boolean;

  /**
   * Returns the full name.
   *
   * @returns `owner.member`.
   *
   * @example
   * ```ts
   * import { QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const text: string = QualifiedName.parse("notes.capture").toString();
   * ```
   */
  public toString(): string;
}

/**
 * What identifies a build to the local protocol: its product version, its
 * protocol version and its fingerprint. A runtime serves only clients of its
 * own build.
 */
export declare class BuildIdentity {
  /**
   * The protocol version this package was built with, stamped by the build
   * from the root manifest.
   */
  public static readonly supportedProtocolVersion: number;

  /**
   * The product version, such as `0.0.1`.
   */
  public readonly productVersion: string;

  /**
   * The protocol version; a positive integer.
   */
  public readonly protocolVersion: number;

  /**
   * The fingerprint of the inputs the build was compiled from.
   */
  public readonly fingerprint: string;

  /**
   * Creates the identity.
   *
   * @param productVersion The product version; not whitespace only.
   * @param protocolVersion The protocol version; a positive integer.
   * @param fingerprint The build fingerprint; not whitespace only.
   * @throws ArgumentException synchronously when the product version or
   * fingerprint is empty or whitespace only.
   * @throws ArgumentOutOfRangeException synchronously when the protocol
   * version is not a positive integer.
   *
   * @example
   * ```ts
   * import { BuildIdentity } from "@noldova/desktop.protocol";
   *
   * export const identity: BuildIdentity = new BuildIdentity("0.0.1", BuildIdentity.supportedProtocolVersion, "9f2c41");
   * ```
   */
  public constructor(productVersion: string, protocolVersion: number, fingerprint: string);

  /**
   * Parses a protocol version stamped as text.
   *
   * @param text The digits of a positive integer, without a sign or leading
   * zeros.
   * @returns The protocol version.
   * @throws ArgumentException synchronously when the text is not a positive
   * integer, such as an unstamped placeholder.
   *
   * @example
   * ```ts
   * import { BuildIdentity } from "@noldova/desktop.protocol";
   *
   * export const version: number = BuildIdentity.parseProtocolVersion("1");
   * ```
   */
  public static parseProtocolVersion(text: string): number;

  /**
   * Reads an identity from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The identity.
   * @throws JsonException synchronously when a field is unknown, missing, has
   * the wrong type or breaks the constructor's rules; its path names the
   * field.
   *
   * @example
   * ```ts
   * import { BuildIdentity } from "@noldova/desktop.protocol";
   *
   * export const identity: BuildIdentity = BuildIdentity.fromJson({ productVersion: "0.0.1", protocolVersion: 1, fingerprint: "9f2c41" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): BuildIdentity;

  /**
   * Checks whether this identity's runtime can serve a client.
   *
   * @param other The client's identity.
   * @returns `UnsupportedVersion` when the protocol versions differ,
   * `BuildMismatch` when the fingerprints or product versions differ, and
   * `null` when the client is served.
   *
   * @example
   * ```ts
   * import { type BuildIdentity, FailureCode } from "@noldova/desktop.protocol";
   *
   * export function canServe(runtime: BuildIdentity, client: BuildIdentity): boolean {
   *   const mismatch: FailureCode | null = runtime.findMismatch(client);
   *   return mismatch === null;
   * }
   * ```
   */
  public findMismatch(other: BuildIdentity): FailureCode | null;

  /**
   * Returns the wire form.
   *
   * @returns The `productVersion`, `protocolVersion` and `fingerprint`
   * fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { BuildIdentity } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new BuildIdentity("0.0.1", 1, "9f2c41").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Why something failed, as a response carries it.
 */
export declare class Failure {
  /**
   * The kind of failure.
   */
  public readonly code: FailureCode;

  /**
   * A sentence a person can read, without secrets.
   */
  public readonly message: string;

  /**
   * Structured data a failure defines, such as the runtime handover of a
   * `BuildMismatch` or the running work of a `Conflict` answer to
   * `desktop.stop`; absent when the failure defines none.
   */
  public readonly details: JsonObject | undefined;

  /**
   * Creates the failure.
   *
   * @param code The kind of failure.
   * @param message A sentence describing it; not whitespace only.
   * @param details The failure's structured data; omit it when the failure
   * defines none.
   * @throws ArgumentException synchronously when the message is empty or
   * whitespace only.
   *
   * @example
   * ```ts
   * import { Failure, FailureCode } from "@noldova/desktop.protocol";
   *
   * export const failure: Failure = new Failure(FailureCode.NotFound, "The conversation does not exist.");
   * ```
   */
  public constructor(code: FailureCode, message: string, details?: JsonObject);

  /**
   * Reads a failure from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure to read reports; `$` by default.
   * @returns The failure.
   * @throws JsonException synchronously when the code is unknown, the
   * message is missing or blank, or `details` is present but not an object;
   * its path names the field.
   *
   * @example
   * ```ts
   * import { Failure } from "@noldova/desktop.protocol";
   *
   * export const failure: Failure = Failure.fromJson({ code: "Conflict", message: "Work is running.", details: { descriptions: ["A reply"] } });
   * ```
   */
  public static fromJson(value: unknown, path?: string): Failure;

  /**
   * Returns the wire form.
   *
   * @returns The `code` and `message` fields, and `details` when the
   * failure has them.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { Failure, FailureCode } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new Failure(FailureCode.Unavailable, "The runtime is shutting down.").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Where to find the runtime that owns a data directory: its build and the
 * program it runs from. A `BuildMismatch` failure carries it as its
 * details, so a client of another build can hand the person over to the
 * owner. Its wire form never changes after protocol version 1.
 */
export declare class RuntimeHandover {
  /**
   * The owning runtime's build.
   */
  public readonly identity: BuildIdentity;

  /**
   * The full path of the program the owning runtime runs from.
   */
  public readonly executablePath: string;

  /**
   * Creates the handover.
   *
   * @param identity The owning runtime's build.
   * @param executablePath The program's full path; not whitespace only.
   * @throws ArgumentException synchronously when the path is empty or
   * whitespace only.
   *
   * @example
   * ```ts
   * import { BuildIdentity, RuntimeHandover } from "@noldova/desktop.protocol";
   *
   * export const handover: RuntimeHandover = new RuntimeHandover(new BuildIdentity("0.0.2", 1, "7a10be"), "/Applications/Noldova Desktop Sample.app/Contents/MacOS/Noldova Desktop Sample");
   * ```
   */
  public constructor(identity: BuildIdentity, executablePath: string);

  /**
   * Reads a handover from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The handover.
   * @throws JsonException synchronously when a field is unknown, missing, has
   * the wrong type or breaks the rules, in the handover or its identity; its
   * path names the field.
   *
   * @example
   * ```ts
   * import { type Failure, RuntimeHandover } from "@noldova/desktop.protocol";
   *
   * export function readHandover(failure: Failure): RuntimeHandover | undefined {
   *   return failure.details === undefined ? undefined : RuntimeHandover.fromJson(failure.details, "$.failure.details");
   * }
   * ```
   */
  public static fromJson(value: unknown, path?: string): RuntimeHandover;

  /**
   * Returns the wire form.
   *
   * @returns The `identity` and `executablePath` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { BuildIdentity, RuntimeHandover } from "@noldova/desktop.protocol";
   *
   * export const details: JsonObject = new RuntimeHandover(new BuildIdentity("0.0.2", 1, "7a10be"), "C:\\Program Files\\Noldova Desktop Sample\\Noldova Desktop Sample.exe").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.stop`, which asks a runtime to stop. Its wire form
 * never changes after protocol version 1: every build reads and writes the
 * form with only `policy`, so any build can stop any earlier one, and a
 * client sends `keepsWhileShared` and `quitsAll` only to a runtime of its own
 * build.
 */
export declare class StopRequest {
  /**
   * How the runtime treats work in progress.
   */
  public readonly policy: StopPolicy;

  /**
   * Whether the runtime keeps running, its work untouched, while another
   * client is connected, answering with a {@link KeptRuntime} instead of
   * applying the policy.
   */
  public readonly keepsWhileShared: boolean;

  /**
   * Whether the stop is part of quitting the whole app, as the app's own Quit
   * and `noldova-desktop quit` do, rather than a restart; a runtime that
   * accepts it ends the lasting pseudo-terminals at its stop unless the
   * device setting `desktop.keepTerminalsOnQuit` keeps them.
   */
  public readonly quitsAll: boolean;

  /**
   * Creates the request.
   *
   * @param policy How the runtime treats work in progress.
   * @param keepsWhileShared Whether the runtime keeps running while another
   * client is connected; `false` by default.
   * @param quitsAll Whether the stop is part of quitting the whole app;
   * `false` by default.
   *
   * @example
   * ```ts
   * import { StopPolicy, StopRequest } from "@noldova/desktop.protocol";
   *
   * export const request: StopRequest = new StopRequest(StopPolicy.IfIdle, true);
   * ```
   */
  public constructor(policy: StopPolicy, keepsWhileShared?: boolean, quitsAll?: boolean);

  /**
   * Reads a request from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The request; `keepsWhileShared` and `quitsAll` are `false` when
   * absent.
   * @throws JsonException synchronously when the policy is missing or
   * unknown, `keepsWhileShared` or `quitsAll` is not a boolean, or another field is
   * present; its path names the field.
   *
   * @example
   * ```ts
   * import { StopRequest } from "@noldova/desktop.protocol";
   *
   * export const request: StopRequest = StopRequest.fromJson({ policy: "StopWork" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): StopRequest;

  /**
   * Returns the wire form.
   *
   * @returns The `policy` field, and `keepsWhileShared` and `quitsAll` only
   * when each is `true`.
   *
   * @example
   * ```ts
   * import { Request, ShellMethods, StopPolicy, StopRequest } from "@noldova/desktop.protocol";
   *
   * export const stop: Request = new Request("r1", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle).toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.restoreDatabase`, which asks the runtime to put a module's checked backup in place of its
 * damaged database.
 */
export declare class RestoreDatabaseRequest {
  /**
   * The module's id.
   */
  public readonly module: string;

  /**
   * When the backup was made, as {@link ModuleStatus.restorableFrom} gives it.
   */
  public readonly backupMadeAt: string;

  /**
   * What the person agreed to stop, as {@link WorkToStop.ids} of the last answer listed it; empty when nothing was
   * running. The runtime stops and restores at its next start, and while anything else runs it refuses with `Conflict`,
   * whose details are a {@link WorkToStop}.
   */
  public readonly confirmedWork: readonly string[];

  /**
   * Creates the request.
   *
   * @param module The module's id.
   * @param backupMadeAt When the backup was made, as an ISO 8601 date and time.
   * @param confirmedWork The ids of the work the person agreed to stop; empty when nothing was running.
   * @throws ArgumentException synchronously when the id is blank or the time is not one.
   *
   * @example
   * ```ts
   * import { RestoreDatabaseRequest } from "@noldova/desktop.protocol";
   *
   * export const request: RestoreDatabaseRequest = new RestoreDatabaseRequest("notes", "2026-10-01T08:00:00.000Z", []);
   * ```
   */
  public constructor(module: string, backupMadeAt: string, confirmedWork: readonly string[]);

  /**
   * Reads a request from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The request.
   * @throws JsonException synchronously when a field is missing or invalid, or another field is present; its path names
   * the field.
   *
   * @example
   * ```ts
   * import { RestoreDatabaseRequest } from "@noldova/desktop.protocol";
   *
   * export const request: RestoreDatabaseRequest = RestoreDatabaseRequest.fromJson({
   *   module: "notes", backupMadeAt: "2026-10-01T08:00:00.000Z", confirmedWork: ["0f8a52c1"]
   * });
   * ```
   */
  public static fromJson(value: unknown, path?: string): RestoreDatabaseRequest;

  /**
   * Returns the wire form.
   *
   * @returns The `module`, `backupMadeAt` and `confirmedWork` fields.
   *
   * @example
   * ```ts
   * import { Request, RestoreDatabaseRequest, ShellMethods } from "@noldova/desktop.protocol";
   *
   * export const restore: Request = new Request(
   *   "r1", ShellMethods.restoreDatabase, new RestoreDatabaseRequest("notes", "2026-10-01T08:00:00.000Z", []).toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The answer to a `desktop.stop` that keeps the runtime running while it is
 * shared: other clients are connected, so it applied no policy and left its
 * work untouched.
 */
export declare class KeptRuntime {
  /**
   * How many other clients are connected; at least 1.
   */
  public readonly keptFor: number;

  /**
   * Creates the answer.
   *
   * @param keptFor How many other clients are connected.
   * @throws ArgumentException synchronously when `keptFor` is not a whole
   * number from 1.
   *
   * @example
   * ```ts
   * import { KeptRuntime } from "@noldova/desktop.protocol";
   *
   * export const kept: KeptRuntime = new KeptRuntime(1);
   * ```
   */
  public constructor(keptFor: number);

  /**
   * Reads an answer from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The answer.
   * @throws JsonException synchronously when `keptFor` is missing or not a
   * whole number from 1, or another field is present; its path names the
   * field.
   *
   * @example
   * ```ts
   * import { KeptRuntime } from "@noldova/desktop.protocol";
   *
   * export const kept: KeptRuntime = KeptRuntime.fromJson({ keptFor: 2 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): KeptRuntime;

  /**
   * Returns the wire form.
   *
   * @returns The `keptFor` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { KeptRuntime } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new KeptRuntime(1).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The answer to a `desktop.quit` whose main process did not stay open.
 */
export declare class QuitReport {
  /**
   * Whether the main process quit or none was connected.
   */
  public readonly outcome: QuitResult;

  /**
   * Creates the answer.
   *
   * @param outcome Whether the main process quit or none was connected.
   *
   * @example
   * ```ts
   * import { QuitReport, QuitResult } from "@noldova/desktop.protocol";
   *
   * export const report: QuitReport = new QuitReport(QuitResult.Quit);
   * ```
   */
  public constructor(outcome: QuitResult);

  /**
   * Reads an answer from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The answer.
   * @throws JsonException synchronously when `outcome` is missing or not a
   * `QuitResult`, or another field is present; its path names the field.
   *
   * @example
   * ```ts
   * import { QuitReport } from "@noldova/desktop.protocol";
   *
   * export const report: QuitReport = QuitReport.fromJson({ outcome: "NoMainProcess" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): QuitReport;

  /**
   * Returns the wire form.
   *
   * @returns The `outcome` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { QuitReport, QuitResult } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new QuitReport(QuitResult.Quit).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.quitAnswered`: a main process asked to quit by
 * `desktop.quitting` stayed open.
 */
export declare class QuitAnswered {
  /**
   * Why the main process stayed open.
   */
  public readonly answer: QuitAnswer;

  /**
   * Creates the payload.
   *
   * @param answer Why the main process stayed open.
   *
   * @example
   * ```ts
   * import { QuitAnswer, QuitAnswered } from "@noldova/desktop.protocol";
   *
   * export const stayed: QuitAnswered = new QuitAnswered(QuitAnswer.Stayed);
   * ```
   */
  public constructor(answer: QuitAnswer);

  /**
   * Reads a payload from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The payload.
   * @throws JsonException synchronously when `answer` is missing or not a
   * `QuitAnswer`, or another field is present; its path names the field.
   *
   * @example
   * ```ts
   * import { QuitAnswered } from "@noldova/desktop.protocol";
   *
   * export const stayed: QuitAnswered = QuitAnswered.fromJson({ answer: "SaveFailed" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): QuitAnswered;

  /**
   * Returns the wire form.
   *
   * @returns The `answer` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { QuitAnswer, QuitAnswered } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new QuitAnswered(QuitAnswer.Stayed).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.update`, which asks a runtime of the same build to
 * prepare for an update.
 */
export declare class UpdateRequest {
  /**
   * The installation's folder in the device folder. While it prepares, the
   * runtime reads the folder's launch barrier every second and goes back to
   * normal once the barrier is gone or its holder no longer runs.
   */
  public readonly installation: string;

  /**
   * Creates the request.
   *
   * @param installation The installation's folder; not whitespace only.
   * @throws ArgumentException synchronously when the folder is empty or
   * whitespace only.
   *
   * @example
   * ```ts
   * import { UpdateRequest } from "@noldova/desktop.protocol";
   *
   * export const request: UpdateRequest = new UpdateRequest("/home/person/.local/state/noldova/desktop/installations/0123456789abcdef");
   * ```
   */
  public constructor(installation: string);

  /**
   * Reads a request from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The request.
   * @throws JsonException synchronously when the installation is missing or
   * blank, or another field is present; its path names the field.
   *
   * @example
   * ```ts
   * import { UpdateRequest } from "@noldova/desktop.protocol";
   *
   * export const request: UpdateRequest = UpdateRequest.fromJson({ installation: "/tmp/installation" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): UpdateRequest;

  /**
   * Returns the wire form.
   *
   * @returns The `installation` field.
   *
   * @example
   * ```ts
   * import { Request, ShellMethods, UpdateRequest } from "@noldova/desktop.protocol";
   *
   * export const update: Request = new Request("r1", ShellMethods.update, new UpdateRequest("/tmp/installation").toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.updating`, which names the update the runtime is
 * preparing for.
 */
export declare class UpdateAnnouncement {
  /**
   * The update's number, which no other update of the same runtime has; `null`
   * from a runtime of a version that didn't number its updates.
   */
  public readonly update: number | null;

  /**
   * Creates the announcement.
   *
   * @param update The update's number, a positive integer, or `null`.
   * @throws ArgumentOutOfRangeException synchronously when the number is not a
   * positive integer.
   *
   * @example
   * ```ts
   * import { UpdateAnnouncement } from "@noldova/desktop.protocol";
   *
   * export const announcement: UpdateAnnouncement = new UpdateAnnouncement(1);
   * ```
   */
  public constructor(update: number | null);

  /**
   * Reads an announcement from its wire form. Fields it doesn't know are left
   * out.
   *
   * @param value The untrusted value; `null` names no update.
   * @param path The path a failure reports; `$` by default.
   * @returns The announcement.
   * @throws JsonException synchronously when the number is missing or invalid;
   * its path names the field.
   *
   * @example
   * ```ts
   * import { UpdateAnnouncement } from "@noldova/desktop.protocol";
   *
   * export const announcement: UpdateAnnouncement = UpdateAnnouncement.fromJson({ update: 1 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): UpdateAnnouncement;

  /**
   * Returns the wire form.
   *
   * @returns The `update` field, or `null` when it names no update.
   *
   * @example
   * ```ts
   * import { Event, ShellEvents, UpdateAnnouncement } from "@noldova/desktop.protocol";
   *
   * export const event: Event = new Event(ShellEvents.updating, new UpdateAnnouncement(1).toJson());
   * ```
   */
  public toJson(): JsonObject | null;
}

/**
 * The payload of `desktop.updateSaved`, a client's answer to `desktop.updating`.
 */
export declare class UpdateSaved {
  /**
   * The client's process id.
   */
  public readonly processId: number;

  /**
   * What kept the client's unsaved state from being saved, such as a module
   * whose save failed or a window that did not answer; empty when everything
   * was saved.
   */
  public readonly problems: readonly string[];

  /**
   * The number of the update the client saved for, as `desktop.updating` gave
   * it; `null` when that event gave none.
   */
  public readonly update: number | null;

  /**
   * Creates the answer.
   *
   * @param processId The client's process id; a positive integer.
   * @param problems What kept the state from being saved, each not
   * whitespace only; copied.
   * @param update The number `desktop.updating` gave, or `null`, the default,
   * when it gave none.
   * @throws ArgumentOutOfRangeException synchronously when the process id or
   * the update's number is not a positive integer.
   * @throws ArgumentException synchronously when a problem is empty or
   * whitespace only.
   *
   * @example
   * ```ts
   * import { UpdateSaved } from "@noldova/desktop.protocol";
   *
   * export const saved: UpdateSaved = new UpdateSaved(4120, [], 1);
   * ```
   */
  public constructor(processId: number, problems: readonly string[], update?: number | null);

  /**
   * Reads an answer from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The answer.
   * @throws JsonException synchronously when a field is missing or invalid,
   * or another field is present; its path names the field.
   *
   * @example
   * ```ts
   * import { UpdateSaved } from "@noldova/desktop.protocol";
   *
   * export const saved: UpdateSaved = UpdateSaved.fromJson({ processId: 4120, problems: [], update: 1 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): UpdateSaved;

  /**
   * Returns the wire form.
   *
   * @returns The `processId` and `problems` fields, and `update` when the
   * answer names one.
   *
   * @example
   * ```ts
   * import { Request, ShellMethods, UpdateSaved } from "@noldova/desktop.protocol";
   *
   * export const saved: Request = new Request("r2", ShellMethods.updateSaved, new UpdateSaved(4120, [], 1).toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A process that must exit before an update replaces the application, as a
 * runtime preparing for the update reports it.
 */
export declare class UpdateProcess {
  /**
   * The process id.
   */
  public readonly processId: number;

  /**
   * The earliest the process can have started, on the clock the operating
   * system's process table uses.
   */
  public readonly earliest: number;

  /**
   * The latest the process can have started, on the same clock.
   */
  public readonly latest: number;

  /**
   * What the process is: a client's kind, such as `mainProcess` or `cli`,
   * `program` for a program a module runs, or `copy` for the mount of an
   * AppImage copy.
   */
  public readonly role: string;

  /**
   * The program's name for people, such as `node`, or `null` when only the role is known.
   */
  public readonly name: string | null;

  /**
   * Creates the process.
   *
   * @param processId The process id; a positive integer.
   * @param earliest The earliest start; finite.
   * @param latest The latest start; finite and no earlier than the earliest.
   * @param role What the process is; not whitespace only.
   * @param name The program's name for people; `null` when only the role is known.
   * @throws ArgumentOutOfRangeException synchronously when the process id is
   * not a positive integer, or a start is not finite or the earliest is later
   * than the latest.
   * @throws ArgumentException synchronously when the role is empty or
   * whitespace only.
   *
   * @example
   * ```ts
   * import { UpdateProcess } from "@noldova/desktop.protocol";
   *
   * export const mainProcess: UpdateProcess = new UpdateProcess(4120, 1500.25, 1501.5, "mainProcess");
   * ```
   */
  public constructor(processId: number, earliest: number, latest: number, role: string, name?: string | null);

  /**
   * Reads a process from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The process.
   * @throws JsonException synchronously when a field is missing or invalid,
   * or another field is present; its path names the field.
   *
   * @example
   * ```ts
   * import { UpdateProcess } from "@noldova/desktop.protocol";
   *
   * export const program: UpdateProcess = UpdateProcess.fromJson({ processId: 4188, earliest: 1600, latest: 1601, role: "program" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): UpdateProcess;

  /**
   * Returns the wire form.
   *
   * @returns The `processId`, `earliest`, `latest` and `role` fields, and `name` when it is known.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { UpdateProcess } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new UpdateProcess(4188, 1600, 1601, "program").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A runtime's answer to `desktop.update`: whether every client saved its
 * state, and the processes that must exit before the update replaces the
 * application.
 */
export declare class UpdateReady {
  /**
   * What kept a client's state from being saved, or a client that did not
   * answer; empty when the runtime is ready.
   */
  public readonly problems: readonly string[];

  /**
   * Every client, every program the runtime's modules run and the mount of
   * its AppImage copy.
   */
  public readonly processes: readonly UpdateProcess[];

  /**
   * Whether no problem stands in the update's way.
   */
  public get isReady(): boolean;

  /**
   * Creates the answer.
   *
   * @param problems What stands in the update's way, each not whitespace
   * only; copied.
   * @param processes The processes that must exit; copied.
   * @throws ArgumentException synchronously when a problem is empty or
   * whitespace only.
   *
   * @example
   * ```ts
   * import { UpdateProcess, UpdateReady } from "@noldova/desktop.protocol";
   *
   * export const ready: UpdateReady = new UpdateReady([], [new UpdateProcess(4120, 1500.25, 1501.5, "mainProcess")]);
   * ```
   */
  public constructor(problems: readonly string[], processes: readonly UpdateProcess[]);

  /**
   * Reads an answer from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The answer.
   * @throws JsonException synchronously when a field is missing or invalid,
   * or another field is present; its path names the field.
   *
   * @example
   * ```ts
   * import { UpdateReady } from "@noldova/desktop.protocol";
   *
   * export const ready: UpdateReady = UpdateReady.fromJson({ problems: [], processes: [] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): UpdateReady;

  /**
   * Returns the wire form.
   *
   * @returns The `problems` and `processes` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { UpdateReady } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new UpdateReady([], []).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.grantFile`: the main process grants one file the
 * person picked, dropped or pasted in a window to the runtime part of the
 * module whose window part asked, for that window's page alone.
 */
export declare class FileGrant {
  /**
   * The longest a grant lives, 600 000 milliseconds, ten minutes; an app may
   * give a shorter lifetime, never a longer one.
   */
  public static readonly maximumLifetime: number;

  /**
   * The grant, 32 lowercase hexadecimal digits the main process draws at
   * random; the window part gets this and never the path.
   */
  public readonly grant: string;

  /**
   * The file's real path, which the runtime opens when the grant is redeemed.
   */
  public readonly path: string;

  /**
   * The file's name as the person sees it.
   */
  public readonly name: string;

  /**
   * The file's media type, `application/octet-stream` when the main process
   * doesn't know it.
   */
  public readonly mediaType: string;

  /**
   * The file's size in bytes when it was granted.
   */
  public readonly size: number;

  /**
   * What the file was when it was granted, its device, file number, size and
   * modification time; a redeem refuses a file that no longer matches it.
   */
  public readonly identity: string;

  /**
   * The id of the module whose runtime part may redeem the grant.
   */
  public readonly module: string;

  /**
   * The window the file was granted in.
   */
  public readonly window: number;

  /**
   * The page of that window the file was granted to.
   */
  public readonly page: number;

  /**
   * How long the grant lives unredeemed, in milliseconds, at most 600 000.
   */
  public readonly lifetime: number;

  /**
   * Whether the file is a copy the main process staged in the app's data
   * folder, such as a pasted image, which the runtime deletes with the grant.
   */
  public readonly isStaged: boolean;

  /**
   * Creates the payload.
   *
   * @param grant The grant, 32 lowercase hexadecimal digits.
   * @param path The file's real path; not whitespace only.
   * @param name The file's name; not whitespace only.
   * @param mediaType The file's media type; not whitespace only.
   * @param size The file's size in bytes, a whole number, zero or more.
   * @param identity The file's identity; not whitespace only.
   * @param module The module's id, in lowercase kebab-case and not `desktop`.
   * @param window The window's id, a positive integer.
   * @param page The page's number, a positive integer.
   * @param lifetime The grant's lifetime in milliseconds, from 1 to 600 000.
   * @param isStaged Whether the file is a staged copy.
   * @throws ArgumentException synchronously when the grant, a text or the
   * module breaks its rule.
   * @throws ArgumentOutOfRangeException synchronously when the size, the
   * window, the page or the lifetime is out of its range.
   *
   * @example
   * ```ts
   * import { FileGrant } from "@noldova/desktop.protocol";
   *
   * export const grant: FileGrant = new FileGrant("8c1f0a3e9b2d4c6f8e0a1b3c5d7e9f21", "/home/person/notes.txt", "notes.txt", "text/plain",
   *   1_204, "66306:1311:1204:1761600000000000000", "notes", 3, 1, 600_000, false);
   * ```
   */
  public constructor(grant: string, path: string, name: string, mediaType: string, size: number, identity: string, module: string, window: number, page: number,
    lifetime: number, isStaged: boolean);

  /**
   * Reads a payload from its wire form, whose staged flag is `staged`.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The payload.
   * @throws JsonException synchronously when a field is missing, has the
   * wrong type or breaks the constructor's rules, or another field is present;
   * its path names the field.
   *
   * @example
   * ```ts
   * import { FileGrant } from "@noldova/desktop.protocol";
   *
   * export const grant: FileGrant = FileGrant.fromJson({
   *   grant: "8c1f0a3e9b2d4c6f8e0a1b3c5d7e9f21", path: "/home/person/notes.txt", name: "notes.txt", mediaType: "text/plain", size: 1_204,
   *   identity: "66306:1311:1204:1761600000000000000", module: "notes", window: 3, page: 1, lifetime: 600_000, staged: false
   * });
   * ```
   */
  public static fromJson(value: unknown, path?: string): FileGrant;

  /**
   * Returns the wire form.
   *
   * @returns Every field, the staged flag as `staged`.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { FileGrant } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new FileGrant("8c1f0a3e9b2d4c6f8e0a1b3c5d7e9f21", "/home/person/notes.txt", "notes.txt", "text/plain", 1_204,
   *   "66306:1311:1204:1761600000000000000", "notes", 3, 1, 600_000, false).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.endFileGrants`: a window's page ended, so every
 * file grant given to it ends.
 */
export declare class FileGrantsEnded {
  /**
   * The window's id.
   */
  public readonly window: number;

  /**
   * The number of the page that ended.
   */
  public readonly page: number;

  /**
   * Creates the payload.
   *
   * @param window The window's id, a positive integer.
   * @param page The page's number, a positive integer.
   * @throws ArgumentOutOfRangeException synchronously when the window or the
   * page is not a positive integer.
   *
   * @example
   * ```ts
   * import { FileGrantsEnded } from "@noldova/desktop.protocol";
   *
   * export const ended: FileGrantsEnded = new FileGrantsEnded(3, 1);
   * ```
   */
  public constructor(window: number, page: number);

  /**
   * Reads a payload from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The payload.
   * @throws JsonException synchronously when `window` or `page` is missing or
   * not a positive integer, or another field is present; its path names the
   * field.
   *
   * @example
   * ```ts
   * import { FileGrantsEnded } from "@noldova/desktop.protocol";
   *
   * export const ended: FileGrantsEnded = FileGrantsEnded.fromJson({ window: 3, page: 1 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): FileGrantsEnded;

  /**
   * Returns the wire form.
   *
   * @returns The `window` and `page` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { FileGrantsEnded } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new FileGrantsEnded(3, 1).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.discardFileGrants`: the file grants a window part
 * no longer needs.
 */
export declare class FileGrantsDiscard {
  /**
   * The most grants one discard names, 256; a window part discards more in several.
   */
  public static readonly maximumGrants: number;

  /**
   * The grants, each named once.
   */
  public readonly grants: readonly string[];

  /**
   * Creates the payload.
   *
   * @param grants From 1 to 256 grants, each 32 lowercase hexadecimal digits
   * and named once.
   * @throws ArgumentException synchronously when there are none, more than
   * 256, a repeat, or a grant that breaks its rule.
   *
   * @example
   * ```ts
   * import { FileGrantsDiscard } from "@noldova/desktop.protocol";
   *
   * export const discard: FileGrantsDiscard = new FileGrantsDiscard(["8c1f0a3e9b2d4c6f8e0a1b3c5d7e9f21"]);
   * ```
   */
  public constructor(grants: readonly string[]);

  /**
   * Reads a payload from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The payload.
   * @throws JsonException synchronously when `grants` is missing, not an
   * array of texts or breaks the constructor's rules, or another field is
   * present; its path names the field.
   *
   * @example
   * ```ts
   * import { FileGrantsDiscard } from "@noldova/desktop.protocol";
   *
   * export const discard: FileGrantsDiscard = FileGrantsDiscard.fromJson({ grants: ["8c1f0a3e9b2d4c6f8e0a1b3c5d7e9f21"] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): FileGrantsDiscard;

  /**
   * Returns the wire form.
   *
   * @returns The `grants` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { FileGrantsDiscard } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new FileGrantsDiscard(["8c1f0a3e9b2d4c6f8e0a1b3c5d7e9f21"]).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.resolveFileShare`: the main process asks the runtime
 * which file a grant on its own scheme shares, for each request a page makes
 * for that address. The runtime answers the grant's `FileGrant`.
 */
export declare class FileShareResolve {
  /**
   * The grant, 32 lowercase hexadecimal digits.
   */
  public readonly grant: string;

  /**
   * Creates the payload.
   *
   * @param grant The grant, 32 lowercase hexadecimal digits.
   * @throws ArgumentException synchronously when the grant breaks its rule.
   *
   * @example
   * ```ts
   * import { FileShareResolve } from "@noldova/desktop.protocol";
   *
   * export const resolve: FileShareResolve = new FileShareResolve("8c1f0a3e9b2d4c6f8e0a1b3c5d7e9f21");
   * ```
   */
  public constructor(grant: string);

  /**
   * Reads a payload from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The payload.
   * @throws JsonException synchronously when `grant` is missing, not a text or
   * breaks the constructor's rule, or another field is present; its path
   * names the field.
   *
   * @example
   * ```ts
   * import { FileShareResolve } from "@noldova/desktop.protocol";
   *
   * export const resolve: FileShareResolve = FileShareResolve.fromJson({ grant: "8c1f0a3e9b2d4c6f8e0a1b3c5d7e9f21" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): FileShareResolve;

  /**
   * Returns the wire form.
   *
   * @returns The `grant` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { FileShareResolve } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new FileShareResolve("8c1f0a3e9b2d4c6f8e0a1b3c5d7e9f21").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * What the main process tells about the app's own microphone.
 */
export declare enum MicrophoneEventKind {
  /**
   * The microphone started for a window.
   */
  Started = "Started",

  /**
   * The next piece of sound.
   */
  Heard = "Heard",

  /**
   * The microphone ended, whatever ended it.
   */
  Ended = "Ended"
}

/**
 * The payload of `desktop.microphone`: the app's own microphone started, heard sound or ended. Each start has a number
 * of its own, so sound that comes late from an earlier start is never taken for the current one's.
 */
export declare class MicrophoneEvent {
  /**
   * What happened.
   */
  public readonly kind: MicrophoneEventKind;

  /**
   * The start's number, a positive integer.
   */
  public readonly attempt: number;

  /**
   * The id of the window the microphone started for.
   */
  public readonly window: number;

  /**
   * The sound as Base64: signed 16-bit little-endian samples, one channel, 16,000 a second; empty unless it is `Heard`.
   */
  public readonly samples: string;

  /**
   * Creates the payload.
   *
   * @param kind What happened.
   * @param attempt The start's number, a positive integer.
   * @param window The window's id, a positive integer.
   * @param samples The sound as Base64, at most 131,072 characters; empty by default.
   * @throws ArgumentOutOfRangeException synchronously when a number is not a positive integer, the sound is too long,
   * `Heard` has no sound, or another kind has some.
   *
   * @example
   * ```ts
   * import { MicrophoneEvent, MicrophoneEventKind } from "@noldova/desktop.protocol";
   *
   * export const started: MicrophoneEvent = new MicrophoneEvent(MicrophoneEventKind.Started, 1, 3);
   * ```
   */
  public constructor(kind: MicrophoneEventKind, attempt: number, window: number, samples?: string);

  /**
   * Reads a payload from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The payload.
   * @throws JsonException synchronously when a field is missing, is one the constructor refuses, or is unknown; its path
   * names the field.
   *
   * @example
   * ```ts
   * import { MicrophoneEvent } from "@noldova/desktop.protocol";
   *
   * export const ended: MicrophoneEvent = MicrophoneEvent.fromJson({ kind: "Ended", attempt: 1, window: 3 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): MicrophoneEvent;

  /**
   * Gives the payload's wire form.
   *
   * @returns The JSON object, without `samples` when there are none.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { MicrophoneEvent, MicrophoneEventKind } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new MicrophoneEvent(MicrophoneEventKind.Ended, 1, 3).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.microphoneReceiverLost`: the start whose runtime part no longer receives the microphone.
 */
export declare class MicrophoneReceiverLost {
  /**
   * The start's number, a positive integer.
   */
  public readonly attempt: number;

  /**
   * Creates the payload.
   *
   * @param attempt The start's number, a positive integer.
   * @throws ArgumentOutOfRangeException synchronously when the number is not a positive integer.
   *
   * @example
   * ```ts
   * import { MicrophoneReceiverLost } from "@noldova/desktop.protocol";
   *
   * export const lost: MicrophoneReceiverLost = new MicrophoneReceiverLost(1);
   * ```
   */
  public constructor(attempt: number);

  /**
   * Reads a payload from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The payload.
   * @throws JsonException synchronously when the number is missing or not a positive integer, or a field is unknown; its
   * path names the field.
   *
   * @example
   * ```ts
   * import { MicrophoneReceiverLost } from "@noldova/desktop.protocol";
   *
   * export const lost: MicrophoneReceiverLost = MicrophoneReceiverLost.fromJson({ attempt: 1 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): MicrophoneReceiverLost;

  /**
   * Gives the payload's wire form.
   *
   * @returns The JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { MicrophoneReceiverLost } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new MicrophoneReceiverLost(1).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.windowClosed`: a window of the asking main process
 * closed for good.
 */
export declare class WindowClosed {
  /**
   * The window's id, the one its requests carry.
   */
  public readonly window: number;

  /**
   * The window's key, which stays the same across restarts, such as `main`;
   * `null` when the main process didn't name it.
   */
  public readonly windowKey: string | null;

  /**
   * Whether the main process forgot the window, since it closed while
   * others stayed open, so it won't come back after a restart; `false` when
   * it closed but stays listed, such as the last window closed while the
   * app keeps running.
   */
  public readonly isForgotten: boolean;

  /**
   * Creates the payload.
   *
   * @param window The window's id, a positive integer.
   * @param windowKey The window's key, not blank and at most 64 characters;
   * `null` by default.
   * @param isForgotten Whether the main process forgot the window; `false`
   * by default.
   * @throws ArgumentOutOfRangeException synchronously when the id is not a
   * positive integer, or the key is blank or longer than 64 characters.
   *
   * @example
   * ```ts
   * import { WindowClosed } from "@noldova/desktop.protocol";
   *
   * export const closed: WindowClosed = new WindowClosed(3, "window-5d1f0c2e-8a47-4b3e-9f6a-2c81d0e7b934", true);
   * ```
   */
  public constructor(window: number, windowKey?: string | null, isForgotten?: boolean);

  /**
   * Reads a payload from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The payload.
   * @throws JsonException synchronously when `window` is missing or not a
   * positive integer, `windowKey` isn't a key the constructor takes,
   * `isForgotten` isn't a boolean, or another field is present; its path
   * names the field.
   *
   * @example
   * ```ts
   * import { WindowClosed } from "@noldova/desktop.protocol";
   *
   * export const closed: WindowClosed = WindowClosed.fromJson({ window: 3 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WindowClosed;

  /**
   * Returns the wire form.
   *
   * @returns The `window` field, `windowKey` when the key is known, and
   * `isForgotten` when it is `true`.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WindowClosed } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WindowClosed(3).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.windowKeys`: the key of every window the asking
 * main process will bring back, open or kept for a restart.
 */
export declare class WindowKeyList {
  /**
   * The keys, each once, in the order given.
   */
  public readonly keys: readonly string[];

  /**
   * Creates the payload.
   *
   * @param keys The keys, each not blank and at most 64 characters; a key
   * given twice is kept once.
   * @throws ArgumentOutOfRangeException synchronously when a key is blank or
   * longer than 64 characters.
   *
   * @example
   * ```ts
   * import { WindowKeyList } from "@noldova/desktop.protocol";
   *
   * export const list: WindowKeyList = new WindowKeyList(["main", "window-5d1f0c2e-8a47-4b3e-9f6a-2c81d0e7b934"]);
   * ```
   */
  public constructor(keys: readonly string[]);

  /**
   * Reads a payload from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The payload.
   * @throws JsonException synchronously when `keys` is missing, isn't an
   * array of text, holds a key the constructor doesn't take, or another field
   * is present; its path names the field.
   *
   * @example
   * ```ts
   * import { WindowKeyList } from "@noldova/desktop.protocol";
   *
   * export const list: WindowKeyList = WindowKeyList.fromJson({ keys: ["main"] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WindowKeyList;

  /**
   * Returns the wire form.
   *
   * @returns The `keys` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WindowKeyList } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WindowKeyList(["main"]).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Which window's state a request reads or writes: the device that recorded
 * it and the window on that device. State tied to a display or a window is
 * kept for the device and window that recorded it.
 */
export declare class WindowStateKey {
  /**
   * The device's identity.
   */
  public readonly device: string;

  /**
   * The window's identity on the device.
   */
  public readonly window: string;

  /**
   * Creates the key.
   *
   * @param device The device's identity; not whitespace only.
   * @param window The window's identity; not whitespace only.
   * @throws ArgumentException synchronously when either is empty or
   * whitespace only.
   *
   * @example
   * ```ts
   * import { WindowStateKey } from "@noldova/desktop.protocol";
   *
   * export const key: WindowStateKey = new WindowStateKey("1b4e28ba-2fa1-41d2-883f-0016d3cca427", "main");
   * ```
   */
  public constructor(device: string, window: string);

  /**
   * Reads a key from its wire form, the payload of `desktop.readWindowBounds`
   * and `desktop.readWindowLayout`.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The key.
   * @throws JsonException synchronously when a field is missing, blank or
   * not a string, or another field is present; its path names the field.
   *
   * @example
   * ```ts
   * import { WindowStateKey } from "@noldova/desktop.protocol";
   *
   * export const key: WindowStateKey = WindowStateKey.fromJson({ device: "1b4e28ba-2fa1-41d2-883f-0016d3cca427", window: "main" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WindowStateKey;

  /**
   * Returns the wire form.
   *
   * @returns The `device` and `window` fields.
   *
   * @example
   * ```ts
   * import { Request, ShellMethods, WindowStateKey } from "@noldova/desktop.protocol";
   *
   * export const read: Request = new Request("r1", ShellMethods.readWindowBounds, new WindowStateKey("1b4e28ba-2fa1-41d2-883f-0016d3cca427", "main").toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.writeWindowBounds` and `desktop.writeWindowLayout`:
 * the window's key and the state to keep for it. The shell stores the state
 * as given; its owner, the main process for bounds and the window for layout,
 * defines its form.
 */
export declare class WindowStateWrite {
  /**
   * The window whose state is written.
   */
  public readonly key: WindowStateKey;

  /**
   * The state to keep.
   */
  public readonly value: JsonObject;

  /**
   * Creates the write.
   *
   * @param key The window.
   * @param value The state to keep.
   *
   * @example
   * ```ts
   * import { WindowStateKey, WindowStateWrite } from "@noldova/desktop.protocol";
   *
   * export const write: WindowStateWrite = new WindowStateWrite(new WindowStateKey("1b4e28ba-2fa1-41d2-883f-0016d3cca427", "main"), { width: 1280, height: 800 });
   * ```
   */
  public constructor(key: WindowStateKey, value: JsonObject);

  /**
   * Reads a write from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The write.
   * @throws JsonException synchronously when the key's fields are invalid,
   * the value is missing or not an object, or another field is present;
   * its path names the field.
   *
   * @example
   * ```ts
   * import { WindowStateWrite } from "@noldova/desktop.protocol";
   *
   * export const write: WindowStateWrite = WindowStateWrite.fromJson({ device: "1b4e28ba-2fa1-41d2-883f-0016d3cca427", window: "main", value: { width: 1280 } });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WindowStateWrite;

  /**
   * Returns the wire form.
   *
   * @returns The key's `device` and `window` fields and the `value` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WindowStateKey, WindowStateWrite } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WindowStateWrite(new WindowStateKey("1b4e28ba-2fa1-41d2-883f-0016d3cca427", "main"), { width: 1280 }).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.writeWindowLayouts`: the states to keep together,
 * all of them or none.
 */
export declare class WindowStateWrites {
  /**
   * The windows' states, at least one.
   */
  public readonly writes: readonly WindowStateWrite[];

  /**
   * Creates the writes.
   *
   * @param writes The windows' states, at least one.
   * @throws ArgumentException synchronously when `writes` is empty.
   *
   * @example
   * ```ts
   * import { WindowStateKey, WindowStateWrite, WindowStateWrites } from "@noldova/desktop.protocol";
   *
   * export const writes: WindowStateWrites = new WindowStateWrites([new WindowStateWrite(new WindowStateKey("1b4e28ba-2fa1-41d2-883f-0016d3cca427", "main"), { version: 3 })]);
   * ```
   */
  public constructor(writes: readonly WindowStateWrite[]);

  /**
   * Reads the writes from their wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The writes.
   * @throws JsonException synchronously when a write is invalid, there is
   * none, or another field is present; its path names the field.
   *
   * @example
   * ```ts
   * import { WindowStateWrites } from "@noldova/desktop.protocol";
   *
   * export const writes: WindowStateWrites = WindowStateWrites.fromJson({ writes: [{ device: "1b4e28ba-2fa1-41d2-883f-0016d3cca427", window: "main", value: { version: 3 } }] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WindowStateWrites;

  /**
   * Returns the wire form.
   *
   * @returns The `writes` field, with each write's own wire form.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WindowStateKey, WindowStateWrite, WindowStateWrites } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WindowStateWrites([new WindowStateWrite(new WindowStateKey("1b4e28ba-2fa1-41d2-883f-0016d3cca427", "main"), { version: 3 })]).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The answer to `desktop.readWindowBounds` and `desktop.readWindowLayout`: the
 * state kept for the window, or `null` when none is kept.
 */
export declare class WindowStateValue {
  /**
   * The kept state, or `null`.
   */
  public readonly value: JsonObject | null;

  /**
   * Creates the answer.
   *
   * @param value The kept state, or `null` when none is kept.
   *
   * @example
   * ```ts
   * import { WindowStateValue } from "@noldova/desktop.protocol";
   *
   * export const answer: WindowStateValue = new WindowStateValue(null);
   * ```
   */
  public constructor(value: JsonObject | null);

  /**
   * Reads an answer from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The answer.
   * @throws JsonException synchronously when the value is missing or neither
   * an object nor `null`, or another field is present; its path names the
   * field.
   *
   * @example
   * ```ts
   * import { WindowStateValue } from "@noldova/desktop.protocol";
   *
   * export const answer: WindowStateValue = WindowStateValue.fromJson({ value: { width: 1280 } });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WindowStateValue;

  /**
   * Returns the wire form.
   *
   * @returns The `value` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WindowStateValue } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WindowStateValue({ width: 1280 }).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The work a restore would stop, as a `Conflict` answer to
 * `desktop.restoreDatabase` carries it in its details. The ids tell the work
 * the person agreed to stop from work that began later with the same
 * description.
 */
export declare class WorkToStop {
  /**
   * The id of each piece of work.
   */
  public readonly ids: readonly string[];

  /**
   * What each piece of work is, in the order of {@link ids}.
   */
  public readonly descriptions: readonly string[];

  /**
   * Creates the list.
   *
   * @param ids At least one id, none blank. The list keeps its own copy.
   * @param descriptions One description for each id, none blank.
   * @throws ArgumentException synchronously when the ids are empty, an item is
   * blank or the lists differ in length.
   *
   * @example
   * ```ts
   * import { WorkToStop } from "@noldova/desktop.protocol";
   *
   * export const work: WorkToStop = new WorkToStop(["0f8a52c1"], ["A reply in Planning"]);
   * ```
   */
  public constructor(ids: readonly string[], descriptions: readonly string[]);

  /**
   * Reads the list from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The list.
   * @throws JsonException synchronously when a field is missing or invalid, or
   * another field is present; its path names the field.
   *
   * @example
   * ```ts
   * import { WorkToStop } from "@noldova/desktop.protocol";
   *
   * export const work: WorkToStop = WorkToStop.fromJson({ ids: ["0f8a52c1"], descriptions: ["A reply in Planning"] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WorkToStop;

  /**
   * Returns the wire form.
   *
   * @returns The `ids` and `descriptions` fields.
   *
   * @example
   * ```ts
   * import { WorkToStop } from "@noldova/desktop.protocol";
   *
   * export const text: string = JSON.stringify(new WorkToStop(["0f8a52c1"], ["A reply in Planning"]).toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The work in progress that keeps a runtime from stopping, as a `Conflict`
 * answer to `desktop.stop` carries it in its details. Its wire form never
 * changes after protocol version 1.
 */
export declare class RunningWork {
  /**
   * Sentences describing each piece of work, in the order the runtime lists
   * them.
   */
  public readonly descriptions: readonly string[];

  /**
   * Creates the list.
   *
   * @param descriptions At least one description, none whitespace only. The
   * list keeps its own copy.
   * @throws ArgumentException synchronously when the list is empty or a
   * description is empty or whitespace only.
   *
   * @example
   * ```ts
   * import { RunningWork } from "@noldova/desktop.protocol";
   *
   * export const work: RunningWork = new RunningWork(["A reply in Planning", "A command in a terminal"]);
   * ```
   */
  public constructor(descriptions: readonly string[]);

  /**
   * Reads the list from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The list.
   * @throws JsonException synchronously when `descriptions` is missing, not
   * an array of strings, empty or holds a blank description, or another
   * field is present; its path names the field or item.
   *
   * @example
   * ```ts
   * import { RunningWork } from "@noldova/desktop.protocol";
   *
   * export const work: RunningWork = RunningWork.fromJson({ descriptions: ["A reply in Planning"] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): RunningWork;

  /**
   * Returns the wire form.
   *
   * @returns The `descriptions` field.
   *
   * @example
   * ```ts
   * import { Failure, FailureCode, RunningWork } from "@noldova/desktop.protocol";
   *
   * export const conflict: Failure = new Failure(FailureCode.Conflict, "Work is in progress.", new RunningWork(["A reply in Planning"]).toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * What one kind of running work is called, so that an app's tray menu can
 * count it, such as "1 command running" and "35 commands running".
 */
export declare class WorkKind {
  /**
   * The kind of work that names no other: "task" and "tasks".
   */
  public static readonly task: WorkKind;

  /**
   * What one piece of the work is called, such as "command".
   */
  public readonly one: string;

  /**
   * What several pieces of the work are called, such as "commands".
   */
  public readonly many: string;

  /**
   * Creates the kind.
   *
   * @param one What one piece is called.
   * @param many What several pieces are called.
   * @throws ArgumentException synchronously when a name is null, empty or
   * whitespace only.
   *
   * @example
   * ```ts
   * import { WorkKind } from "@noldova/desktop.protocol";
   *
   * export const command: WorkKind = new WorkKind("command", "commands");
   * ```
   */
  public constructor(one: string, many: string);

  /**
   * Reads it from its wire form. Unknown fields are ignored.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The value read.
   * @throws JsonException synchronously when a field is missing or invalid.
   *
   * @example
   * ```ts
   * import { WorkKind } from "@noldova/desktop.protocol";
   *
   * export const read: WorkKind = WorkKind.fromJson({ one: "command", many: "commands" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WorkKind;

  /**
   * Whether another kind has the same names, so that both are counted together.
   *
   * @param other The other kind.
   * @returns Whether both names are the same.
   *
   * @example
   * ```ts
   * import { WorkKind } from "@noldova/desktop.protocol";
   *
   * export function isTask(kind: WorkKind): boolean {
   *   return kind.isSameAs(WorkKind.task);
   * }
   * ```
   */
  public isSameAs(other: WorkKind): boolean;

  /**
   * Returns the wire form.
   *
   * @returns The `one` and `many` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WorkKind } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WorkKind("command", "commands").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * How many pieces of one kind of work are running.
 */
export declare class WorkCount {
  /**
   * The kind of work.
   */
  public readonly kind: WorkKind;

  /**
   * How many pieces run, at least one.
   */
  public readonly count: number;

  /**
   * Creates the count.
   *
   * @param kind The kind of work.
   * @param count How many pieces run, a whole number from 1.
   * @throws ArgumentException synchronously when the count is not a whole
   * number from 1.
   *
   * @example
   * ```ts
   * import { WorkCount, WorkKind } from "@noldova/desktop.protocol";
   *
   * export const tasks: WorkCount = new WorkCount(WorkKind.task, 3);
   * ```
   */
  public constructor(kind: WorkKind, count: number);

  /**
   * Reads it from its wire form. Unknown fields are ignored.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The value read.
   * @throws JsonException synchronously when a field is missing or invalid.
   *
   * @example
   * ```ts
   * import { WorkCount } from "@noldova/desktop.protocol";
   *
   * export const read: WorkCount = WorkCount.fromJson({ kind: { one: "command", many: "commands" }, count: 35 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WorkCount;

  /**
   * Returns the wire form.
   *
   * @returns The `kind` and `count` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WorkCount, WorkKind } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WorkCount(WorkKind.task, 3).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Something that waits for the person's answer, which the app's tray menu
 * lists at its top.
 */
export declare class WaitingItem {
  /**
   * What waits, as the person reads it.
   */
  public readonly title: string;

  /**
   * The command that shows it, which a click on its row runs in a window.
   */
  public readonly open: CommandRun;

  /**
   * Creates the item.
   *
   * @param title What waits, as the person reads it.
   * @param open The command that shows it. It runs after the answer too, when
   * the click comes late, so it only shows something and answers nothing.
   * @throws ArgumentException synchronously when the title is null, empty or
   * whitespace only.
   *
   * @example
   * ```ts
   * import { CommandRun, QualifiedName, WaitingItem } from "@noldova/desktop.protocol";
   *
   * export const item: WaitingItem = new WaitingItem("A note needs a name", new CommandRun(QualifiedName.parse("notes.open"), { note: "7" }));
   * ```
   */
  public constructor(title: string, open: CommandRun);

  /**
   * Reads it from its wire form. Unknown fields are ignored.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The value read.
   * @throws JsonException synchronously when a field is missing or invalid.
   *
   * @example
   * ```ts
   * import { WaitingItem } from "@noldova/desktop.protocol";
   *
   * export const read: WaitingItem = WaitingItem.fromJson({ title: "A note needs a name", open: { name: "notes.open", arguments: null } });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WaitingItem;

  /**
   * Returns the wire form.
   *
   * @returns The `title` and `open` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { CommandRun, QualifiedName, WaitingItem } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WaitingItem("A note needs a name", new CommandRun(QualifiedName.parse("notes.open"), null)).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A row a module adds to the app's own menus outside its windows, such as the
 * tray menu or the jump list on Windows, which runs one of its commands.
 */
export declare class LauncherEntry {
  /**
   * The entry's name, owned by its module, such as `terminal.zsh`.
   */
  public readonly name: QualifiedName;

  /**
   * What the row says.
   */
  public readonly title: string;

  /**
   * The command that choosing the row runs in a window.
   */
  public readonly open: CommandRun;

  /**
   * The row's icon, a PNG as a data URL, or `null` for none.
   */
  public readonly image: string | null;

  /**
   * The full path of the `.ico` file that the jump list on Windows shows, or
   * `null` for the app's own icon.
   */
  public readonly iconFile: string | null;

  /**
   * Creates the entry.
   *
   * @param name The entry's name, owned by its module.
   * @param title What the row says.
   * @param open The command that choosing the row runs in a window.
   * @param image The row's icon, a whole PNG of 16 by 16 pixels and at most
   * 16,384 bytes as a data URL; `null`, the default, for none. Checked are
   * the size, each chunk's checksum, one header, image data in chunks that
   * follow each other, and an empty end chunk as the last bytes. The pixels
   * aren't decoded, so a module gives an image that opens.
   * @param iconFile The full path of the `.ico` file that the jump list on
   * Windows shows, which Windows reads itself, so it lies outside `app.asar`;
   * `null`, the default, for the app's own icon.
   * @throws ArgumentException synchronously when the title is null, empty or
   * whitespace only, the image isn't such a data URL, the icon file isn't such
   * a path, or the entry's wire form, its command's arguments included, has
   * more than 65,536 characters.
   *
   * @example
   * ```ts
   * import { CommandRun, LauncherEntry, QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const entry: LauncherEntry = new LauncherEntry(QualifiedName.parse("notes.newNote"), "New note", new CommandRun(QualifiedName.parse("notes.create"), null));
   * ```
   */
  public constructor(name: QualifiedName, title: string, open: CommandRun, image?: string | null, iconFile?: string | null);

  /**
   * Reads it from its wire form. Unknown fields are ignored.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The value read.
   * @throws JsonException synchronously when a field is missing or invalid.
   *
   * @example
   * ```ts
   * import { LauncherEntry } from "@noldova/desktop.protocol";
   *
   * export const read: LauncherEntry = LauncherEntry.fromJson({ name: "notes.newNote", title: "New note", open: { name: "notes.create", arguments: null } });
   * ```
   */
  public static fromJson(value: unknown, path?: string): LauncherEntry;

  /**
   * Returns the wire form.
   *
   * @returns The `name`, `title` and `open` fields, and `image` and `iconFile` when it has them.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { CommandRun, LauncherEntry, QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new LauncherEntry(QualifiedName.parse("notes.newNote"), "New note", new CommandRun(QualifiedName.parse("notes.create"), null)).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Every module's launcher entries, as `desktop.launcherEntries` answers and
 * tells them.
 */
export declare class LauncherReport {
  /**
   * The entries, in the order the menus show them.
   */
  public readonly entries: readonly LauncherEntry[];

  /**
   * How many times the entries have changed before this report. A client keeps
   * the report with the higher sequence, since an event may be handled before
   * an answer that preceded it.
   */
  public readonly sequence: number;

  /**
   * Creates the report.
   *
   * @param entries The entries, possibly none. The report keeps its own copy.
   * @param sequence The report's sequence, a whole number from 0; 0 by default.
   * @throws ArgumentException synchronously when the sequence is not a whole
   * number from 0.
   *
   * @example
   * ```ts
   * import { LauncherReport } from "@noldova/desktop.protocol";
   *
   * export const report: LauncherReport = new LauncherReport([], 3);
   * ```
   */
  public constructor(entries: readonly LauncherEntry[], sequence?: number);

  /**
   * Reads the report from its wire form. Unknown fields are ignored.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The report.
   * @throws JsonException synchronously when a field is missing or invalid.
   *
   * @example
   * ```ts
   * import { LauncherReport } from "@noldova/desktop.protocol";
   *
   * export const report: LauncherReport = LauncherReport.fromJson({ entries: [], sequence: 0 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): LauncherReport;

  /**
   * Whether this report is newer than another.
   *
   * @param other The other report, or `null` when there is none.
   * @returns Whether there is no other report or this one's sequence is higher.
   *
   * @example
   * ```ts
   * import type { LauncherReport } from "@noldova/desktop.protocol";
   *
   * export function newest(current: LauncherReport | null, heard: LauncherReport): LauncherReport | null {
   *   return heard.isNewerThan(current) ? heard : current;
   * }
   * ```
   */
  public isNewerThan(other: LauncherReport | null): boolean;

  /**
   * Returns the wire form.
   *
   * @returns The `entries` and `sequence` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { LauncherReport } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new LauncherReport([]).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The work a runtime has in progress, as `desktop.work` answers it. Unlike
 * `RunningWork`, the list may be empty.
 */
export declare class WorkReport {
  /**
   * Sentences describing each piece of work, in the order the runtime lists
   * them.
   */
  public readonly descriptions: readonly string[];

  /**
   * How many times the runtime's work has begun or ended before this report.
   * A client that hears reports both as answers and as `desktop.work` events
   * keeps the one with the higher sequence, since an event may be handled
   * before an answer that preceded it.
   */
  public readonly sequence: number;

  /**
   * How many pieces of each kind of work run, in the order the kinds first
   * began, or `null` when no module named a kind. Work that its module leaves
   * out of the count is only in `descriptions`.
   */
  public readonly counts: readonly WorkCount[] | null;

  /**
   * What waits for the person's answer, the oldest first.
   */
  public readonly waiting: readonly WaitingItem[];

  /**
   * Creates the report.
   *
   * @param descriptions The descriptions, possibly none, none whitespace
   * only. The report keeps its own copy.
   * @param sequence The report's sequence, a whole number from 0; 0 by default.
   * @param counts How many pieces of each kind run, or `null`, the default,
   * when no module named a kind.
   * @param waiting What waits for the person, the oldest first; none by default.
   * @throws ArgumentException synchronously when a description is null,
   * empty or whitespace only, or the sequence is not a whole number from 0.
   *
   * @example
   * ```ts
   * import { WorkReport } from "@noldova/desktop.protocol";
   *
   * export const report: WorkReport = new WorkReport(["Indexing the project"], 3);
   * ```
   */
  public constructor(descriptions: readonly string[], sequence?: number, counts?: readonly WorkCount[] | null, waiting?: readonly WaitingItem[]);

  /**
   * The running work to show as a count: `counts`, or every piece as a task
   * when no module named a kind.
   */
  public get running(): readonly WorkCount[];

  /**
   * Reads the report from its wire form. Unknown fields are ignored.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The report.
   * @throws JsonException synchronously when `descriptions` or `sequence` is
   * missing or invalid, or `counts` or `waiting` is given and invalid.
   *
   * @example
   * ```ts
   * import { WorkReport } from "@noldova/desktop.protocol";
   *
   * export const report: WorkReport = WorkReport.fromJson({ descriptions: [], sequence: 0 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WorkReport;

  /**
   * Whether this report is newer than another.
   *
   * @param other The other report, or `null` when there is none.
   * @returns Whether there is no other report or this one's sequence is higher.
   *
   * @example
   * ```ts
   * import { WorkReport } from "@noldova/desktop.protocol";
   *
   * export function newest(current: WorkReport | null, heard: WorkReport): WorkReport | null {
   *   return heard.isNewerThan(current) ? heard : current;
   * }
   * ```
   */
  public isNewerThan(other: WorkReport | null): boolean;

  /**
   * Returns the wire form.
   *
   * @returns The `descriptions` and `sequence` fields, `counts` when a module
   * named a kind, and `waiting` when something waits.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WorkReport } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WorkReport([]).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * What one parameter of a web view's debugging call may hold, as a module's
 * `webViews.json` declares it: one of its values, a number in its range, a
 * text up to its length, an object of its fields, or, with none of them, any
 * value.
 */
export declare class WebViewParameter {
  /**
   * Whether a call must give the parameter.
   */
  public readonly isRequired: boolean;

  /**
   * The values the parameter may hold, or `null` when it is not held to a
   * list.
   */
  public readonly values: readonly (string | number | boolean)[] | null;

  /**
   * The least number the parameter may hold, or `null`.
   */
  public readonly minimum: number | null;

  /**
   * The greatest number the parameter may hold, or `null`.
   */
  public readonly maximum: number | null;

  /**
   * The longest text the parameter may hold, in UTF-16 code units, or
   * `null`.
   */
  public readonly maxLength: number | null;

  /**
   * The fields of an object the parameter holds, each under its rule, or
   * `null` when it is not held to an object.
   */
  public readonly fields: ReadonlyMap<string, WebViewParameter> | null;

  /**
   * Creates the rule; it gives at most one of values, a range, a maximum
   * length and fields.
   *
   * @param isRequired Whether a call must give the parameter; `false` by
   * default.
   * @param values Distinct texts, finite numbers or booleans, at least one,
   * or `null`, the default.
   * @param minimum A finite least number, or `null`, the default.
   * @param maximum A finite greatest number, no less than the minimum, or
   * `null`, the default.
   * @param maxLength A positive integer, or `null`, the default.
   * @param fields The fields, each named in camelCase, or `null`, the
   * default.
   * @throws ArgumentException synchronously when the rule gives more than one
   * of them, or one of them is invalid.
   *
   * @example
   * ```ts
   * import { WebViewParameter } from "@noldova/desktop.protocol";
   *
   * export const width: WebViewParameter = new WebViewParameter(true, null, 1, 4096);
   * ```
   */
  public constructor(
    isRequired?: boolean,
    values?: readonly (string | number | boolean)[] | null,
    minimum?: number | null,
    maximum?: number | null,
    maxLength?: number | null,
    fields?: ReadonlyMap<string, WebViewParameter> | null);

  /**
   * Reads a rule from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The rule.
   * @throws JsonException synchronously when the value is not a valid rule,
   * or has a field a rule doesn't have.
   *
   * @example
   * ```ts
   * import { WebViewParameter } from "@noldova/desktop.protocol";
   *
   * export const format: WebViewParameter = WebViewParameter.fromJson({ values: ["png", "jpeg"] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewParameter;

  /**
   * Reads an object of named rules, such as a method's parameters.
   *
   * @param reader A reader over the object.
   * @returns The rules by name.
   * @throws JsonException synchronously when a name is not camelCase or a
   * rule is invalid, naming its path.
   *
   * @example
   * ```ts
   * import { JsonReader } from "@noldova/context.json";
   * import { WebViewParameter } from "@noldova/desktop.protocol";
   *
   * export const fields: ReadonlyMap<string, WebViewParameter> = WebViewParameter.readFields(JsonReader.fromValue({ width: { maximum: 4096 } }));
   * ```
   */
  public static readFields(reader: JsonReader): ReadonlyMap<string, WebViewParameter>;

  /**
   * Whether a value is an object that holds only the named fields, each as
   * its rule allows, and every required one.
   *
   * @param fields The rules by name.
   * @param value The value.
   * @returns True when the rules allow it.
   *
   * @example
   * ```ts
   * import { WebViewParameter } from "@noldova/desktop.protocol";
   *
   * export const isAllowed: boolean = WebViewParameter.allowsFields(new Map([["width", new WebViewParameter()]]), { width: 10 });
   * ```
   */
  public static allowsFields(fields: ReadonlyMap<string, WebViewParameter>, value: unknown): boolean;

  /**
   * Whether the parameter may hold a value.
   *
   * @param value The value a call gives.
   * @returns True when the rule allows it.
   *
   * @example
   * ```ts
   * import { WebViewParameter } from "@noldova/desktop.protocol";
   *
   * export const isAllowed: boolean = new WebViewParameter(false, null, 0, 100).allows(80);
   * ```
   */
  public allows(value: unknown): boolean;

  /**
   * Writes the rule in its wire form, leaving out what it doesn't give.
   *
   * @returns The rule's JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewParameter } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WebViewParameter(false, null, null, null, 64).toJson();
   * ```
   */
  public toJson(): JsonObject;

  /**
   * Writes an object of named rules in its wire form.
   *
   * @param fields The rules by name.
   * @returns The object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewParameter } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = WebViewParameter.fieldsToJson(new Map([["width", new WebViewParameter()]]));
   * ```
   */
  public static fieldsToJson(fields: ReadonlyMap<string, WebViewParameter>): JsonObject;
}

/**
 * A debugging call a module declares in `webViews.json`, with the parameters
 * its runtime part may send, each under its rule. A method that loads or
 * replaces a document, or undoes what the host holds for the view, is
 * refused.
 */
export declare class WebViewMethod {
  /**
   * The method, a debugging protocol domain, a dot and a name, such as
   * `Page.captureScreenshot`.
   */
  public readonly name: string;

  /**
   * The parameters a call may give, by name.
   */
  public readonly parameters: ReadonlyMap<string, WebViewParameter>;

  /**
   * Creates the method.
   *
   * @param name The method.
   * @param parameters Its parameters, each named in camelCase; none by
   * default.
   * @throws ArgumentException synchronously when the name is not a method,
   * the method is refused, or a parameter's name is not camelCase.
   *
   * @example
   * ```ts
   * import { WebViewMethod, WebViewParameter } from "@noldova/desktop.protocol";
   *
   * export const method: WebViewMethod = new WebViewMethod("Page.captureScreenshot", new Map([["format", new WebViewParameter(false, ["png"])]]));
   * ```
   */
  public constructor(name: string, parameters?: ReadonlyMap<string, WebViewParameter>);

  /**
   * Whether the host keeps a method from every module's web views: it loads
   * or replaces a document, so it would pass the origin check, or it undoes
   * what the host holds for the view, such as its file chooser refusal, its
   * downloads, its lifetime or its certificate check.
   *
   * @param name The method, such as `Page.navigate`.
   * @returns True when it is refused.
   *
   * @example
   * ```ts
   * import { WebViewMethod } from "@noldova/desktop.protocol";
   *
   * export const isRefused: boolean = WebViewMethod.isRefused("Target.createTarget");
   * ```
   */
  public static isRefused(name: string): boolean;

  /**
   * Reads a method from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The method.
   * @throws JsonException synchronously when the value is not a valid
   * method, or has a field a method doesn't have.
   *
   * @example
   * ```ts
   * import { WebViewMethod } from "@noldova/desktop.protocol";
   *
   * export const method: WebViewMethod = WebViewMethod.fromJson({ name: "Page.enable" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewMethod;

  /**
   * Whether a call's parameters are an object that holds only the declared
   * parameters, each as its rule allows, and every required one.
   *
   * @param parameters The call's parameters.
   * @returns True when the declaration allows them.
   *
   * @example
   * ```ts
   * import { WebViewMethod } from "@noldova/desktop.protocol";
   *
   * export const isAllowed: boolean = new WebViewMethod("Page.enable").allows({});
   * ```
   */
  public allows(parameters: unknown): boolean;

  /**
   * Writes the method in its wire form, leaving out parameters when it has
   * none.
   *
   * @returns The method's JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewMethod } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WebViewMethod("Page.enable").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A key a module's pane takes from its web views, by name, with its keys on
 * Windows and Linux and on macOS. A key needs `Mod`, `Ctrl` or `Alt`, or is a
 * function key, and is never one that editing, the operating system or
 * Noldova Desktop holds on its platform; a loading key may also be `Escape`.
 */
export declare class WebViewKey {
  /**
   * The name the `Key` event holds: a lowercase letter followed by letters
   * and digits.
   */
  public readonly name: string;

  /**
   * Its keys on Windows and Linux.
   */
  public readonly keys: readonly KeyChord[];

  /**
   * Its keys on macOS.
   */
  public readonly macKeys: readonly KeyChord[];

  /**
   * Whether it is a loading key, which the pane takes only while the view's
   * page loads, and which may be `Escape`.
   */
  public readonly isLoadingKey: boolean;

  /**
   * Creates the key.
   *
   * @param name The key's name.
   * @param keys One to four keys on Windows and Linux.
   * @param macKeys One to four keys on macOS; `keys` by default.
   * @param isLoadingKey Whether it is a loading key; `false` by default.
   * @throws ArgumentException synchronously when the name is not a lowercase
   * letter followed by letters and digits, a platform has no keys, more than
   * four or one twice, or a key is a typing key, other than `Escape` for a
   * loading key, or one that editing, the operating system or Noldova
   * Desktop holds on that platform.
   *
   * @example
   * ```ts
   * import { KeyChord, WebViewKey } from "@noldova/desktop.protocol";
   *
   * export const reload: WebViewKey = new WebViewKey("reload", [KeyChord.parse("Mod+R"), KeyChord.parse("F5")], [KeyChord.parse("Mod+R")]);
   * export const stop: WebViewKey = new WebViewKey("stop", [KeyChord.parse("Escape")], undefined, true);
   * ```
   */
  public constructor(name: string, keys: readonly KeyChord[], macKeys?: readonly KeyChord[], isLoadingKey?: boolean);

  /**
   * Reads a key from its wire form; `macKeys` is optional.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @param isLoadingKey Whether it is a loading key; `false` by default.
   * @returns The key.
   * @throws JsonException synchronously when the value is not a valid key,
   * or has a field a key doesn't have.
   *
   * @example
   * ```ts
   * import { WebViewKey } from "@noldova/desktop.protocol";
   *
   * export const newTab: WebViewKey = WebViewKey.fromJson({ name: "newTab", keys: ["Mod+T"] });
   * export const stop: WebViewKey = WebViewKey.fromJson({ name: "stop", keys: ["Escape"] }, undefined, true);
   * ```
   */
  public static fromJson(value: unknown, path?: string, isLoadingKey?: boolean): WebViewKey;

  /**
   * The key's keys on a platform.
   *
   * @param platform The platform, as Node.js names it, such as `darwin`.
   * @returns `macKeys` on macOS and `keys` elsewhere.
   *
   * @example
   * ```ts
   * import type { KeyChord, WebViewKey } from "@noldova/desktop.protocol";
   *
   * export function onMac(key: WebViewKey): readonly KeyChord[] {
   *   return key.keysOn("darwin");
   * }
   * ```
   */
  public keysOn(platform: string): readonly KeyChord[];

  /**
   * Whether a press is one of the key's keys on a platform.
   *
   * @param stroke The press.
   * @param platform The platform, as Node.js names it, such as `win32`.
   * @returns True when one of the platform's keys matches it.
   *
   * @example
   * ```ts
   * import type { IKeyStroke, WebViewKey } from "@noldova/desktop.protocol";
   *
   * export function isPressedOnWindows(key: WebViewKey, stroke: IKeyStroke): boolean {
   *   return key.matches(stroke, "win32");
   * }
   * ```
   */
  public matches(stroke: IKeyStroke, platform: string): boolean;

  /**
   * Writes the key in its wire form.
   *
   * @returns The key's JSON object, with all three fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewKey } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = WebViewKey.fromJson({ name: "newTab", keys: ["Mod+T"] }).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The keys that move a pane whose module declares `history` through its pages:
 * `Alt+ArrowLeft` and `Alt+ArrowRight`, on macOS `Mod+BracketLeft` and
 * `Mod+BracketRight`.
 */
export declare class WebViewHistoryKeys {
  /**
   * Lists the keys of a platform.
   *
   * @param platform The platform, as Node.js names it, such as `win32`.
   * @returns The key back, then the key forward.
   *
   * @example
   * ```ts
   * import { type KeyChord, WebViewHistoryKeys } from "@noldova/desktop.protocol";
   *
   * export const keys: readonly KeyChord[] = WebViewHistoryKeys.keysOn("darwin");
   * ```
   */
  public static keysOn(platform: string): readonly KeyChord[];

  /**
   * Finds what a press asks for.
   *
   * @param stroke The press.
   * @param platform The platform, as Node.js names it, such as `win32`.
   * @returns `Back` or `Forward`, or `null` for any other key.
   *
   * @example
   * ```ts
   * import { type IKeyStroke, WebViewAction, WebViewHistoryKeys } from "@noldova/desktop.protocol";
   *
   * export function isBack(stroke: IKeyStroke): boolean {
   *   return WebViewHistoryKeys.find(stroke, "linux") === WebViewAction.Back;
   * }
   * ```
   */
  public static find(stroke: IKeyStroke, platform: string): WebViewAction | null;
}

/**
 * A key a module's pane watches in its web views without taking it: the page
 * still gets the key, and Desktop reports it going down and up as
 * `WatchedKey` events, except while a text field has focus.
 */
export declare class WebViewWatchedKey {
  /**
   * The name the `WatchedKey` event holds: a lowercase letter followed by
   * letters and digits.
   */
  public readonly name: string;

  /**
   * Its keys, the same on every platform: `Space` or a function key, with no
   * modifier.
   */
  public readonly keys: readonly KeyChord[];

  /**
   * Creates the watched key.
   *
   * @param name The key's name.
   * @param keys One to four keys.
   * @throws ArgumentException synchronously when the name is not a lowercase
   * letter followed by letters and digits, there are no keys or more than
   * four, a key repeats, or a key is not `Space` or a function key with no
   * modifier, or the operating system or Desktop holds it.
   *
   * @example
   * ```ts
   * import { KeyChord, WebViewWatchedKey } from "@noldova/desktop.protocol";
   *
   * export const pan: WebViewWatchedKey = new WebViewWatchedKey("pan", [KeyChord.parse("Space")]);
   * ```
   */
  public constructor(name: string, keys: readonly KeyChord[]);

  /**
   * Reads a watched key from its wire form.
   *
   * @param value The parsed JSON value, with `name` and `keys`.
   * @param path The JSON path to report a malformed field at.
   * @returns The watched key.
   * @throws JsonException synchronously when a field is missing, unknown or
   * malformed, at its JSON path.
   *
   * @example
   * ```ts
   * import { WebViewWatchedKey } from "@noldova/desktop.protocol";
   *
   * export const pan: WebViewWatchedKey = WebViewWatchedKey.fromJson({ name: "pan", keys: ["Space"] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewWatchedKey;

  /**
   * Whether a press is one of the key's keys.
   *
   * @param stroke The press.
   * @param platform The platform, as Node.js names it, such as `win32`.
   * @returns True when one of its keys matches it.
   *
   * @example
   * ```ts
   * import type { IKeyStroke, WebViewWatchedKey } from "@noldova/desktop.protocol";
   *
   * export function isPressed(key: WebViewWatchedKey, stroke: IKeyStroke): boolean {
   *   return key.matches(stroke, "linux");
   * }
   * ```
   */
  public matches(stroke: IKeyStroke, platform: string): boolean;

  /**
   * Whether one of its keys is one of the given keys on a platform.
   *
   * @param chords The keys to compare.
   * @param platform The platform, as Node.js names it, such as `darwin`.
   * @returns True when they share a key.
   *
   * @example
   * ```ts
   * import type { WebViewKey, WebViewWatchedKey } from "@noldova/desktop.protocol";
   *
   * export function isTakenToo(watched: WebViewWatchedKey, taken: WebViewKey): boolean {
   *   return watched.overlaps(taken.keysOn("darwin"), "darwin");
   * }
   * ```
   */
  public overlaps(chords: readonly KeyChord[], platform: string): boolean;

  /**
   * Writes the watched key in its wire form.
   *
   * @returns The key's JSON object, with `name` and `keys`.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewWatchedKey } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = WebViewWatchedKey.fromJson({ name: "pan", keys: ["Space"] }).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * What a module's web view filter does, the `filter` of its `webViews.json`: only a module that declares it registers one.
 */
export declare class WebViewFilterDeclaration {
  /**
   * Whether the filter judges its views' requests.
   */
  public readonly requests: boolean;

  /**
   * Whether the filter gives its views' pages a stylesheet and a script.
   */
  public readonly inject: boolean;

  /**
   * Whether the filter is asked about its views' own pages, whose addresses it can cut.
   */
  public readonly pages: boolean;

  /**
   * Creates the declaration.
   *
   * @param requests Whether the filter judges requests.
   * @param inject Whether the filter injects; `false` by default.
   * @param pages Whether the filter is asked about its views' own pages; `false` by default.
   * @throws ArgumentException synchronously when the filter does none of them.
   *
   * @example
   * ```ts
   * import { WebViewFilterDeclaration } from "@noldova/desktop.protocol";
   *
   * export const filter: WebViewFilterDeclaration = new WebViewFilterDeclaration(true);
   * ```
   */
  public constructor(requests: boolean, inject?: boolean, pages?: boolean);

  /**
   * Reads the declaration from its wire form; a field left out is `false`.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The declaration.
   * @throws JsonException synchronously when the value is not a valid declaration.
   *
   * @example
   * ```ts
   * import { WebViewFilterDeclaration } from "@noldova/desktop.protocol";
   *
   * export const filter: WebViewFilterDeclaration = WebViewFilterDeclaration.fromJson({ requests: true, inject: true });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewFilterDeclaration;

  /**
   * Writes the declaration in its wire form.
   *
   * @returns The declaration's JSON object, with the fields that are `true`.
   *
   * @example
   * ```ts
   * import { WebViewFilterDeclaration } from "@noldova/desktop.protocol";
   *
   * export const json = new WebViewFilterDeclaration(true).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * What a module asks of its web views' privacy, the `privacy` of its `webViews.json`: only a module that declares it sets
 * privacy settings, has its views' connections partitioned or follows which sites the person uses.
 */
export declare class WebViewPrivacyDeclaration {
  /**
   * Whether the module sets its profiles' privacy and clears a site's data.
   */
  public readonly settings: boolean;

  /**
   * Whether the app keeps the connections that pages of one site use apart from those of another, from its start and for the whole app.
   */
  public readonly partitionConnections: boolean;

  /**
   * Whether the module's privacy settings may hold a script, which runs in every frame of its views.
   */
  public readonly script: boolean;

  /**
   * Whether the module's runtime part is told that the person used a page, as `PageUsed`, and may ask which sites still store something.
   */
  public readonly siteUse: boolean;

  /**
   * Creates the declaration.
   *
   * @param settings Whether the module sets its profiles' privacy.
   * @param partitionConnections Whether the app partitions its connections; `false` by default.
   * @param script Whether its privacy settings may hold a script; `false` by default.
   * @param siteUse Whether the module follows which sites the person uses; `false` by default.
   * @throws ArgumentException synchronously when the module asks for none of settings, partitioned connections and the sites' use, or for a script
   * without settings.
   *
   * @example
   * ```ts
   * import { WebViewPrivacyDeclaration } from "@noldova/desktop.protocol";
   *
   * export const privacy: WebViewPrivacyDeclaration = new WebViewPrivacyDeclaration(true);
   * ```
   */
  public constructor(settings: boolean, partitionConnections?: boolean, script?: boolean, siteUse?: boolean);

  /**
   * Reads the declaration from its wire form; a field left out is `false`.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The declaration.
   * @throws JsonException synchronously when the value is not a valid declaration.
   *
   * @example
   * ```ts
   * import { WebViewPrivacyDeclaration } from "@noldova/desktop.protocol";
   *
   * export const privacy: WebViewPrivacyDeclaration = WebViewPrivacyDeclaration.fromJson({ settings: true, partitionConnections: true });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewPrivacyDeclaration;

  /**
   * Writes the declaration in its wire form.
   *
   * @returns The declaration's JSON object, with the fields that are `true`.
   *
   * @example
   * ```ts
   * import { WebViewPrivacyDeclaration } from "@noldova/desktop.protocol";
   *
   * export const json = new WebViewPrivacyDeclaration(true).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The privacy settings of one of a module's web view profiles; without any, the views keep the engine's defaults.
 */
export declare class WebViewPrivacy {
  /**
   * Whether third parties' cookies are sent and kept.
   */
  public readonly thirdPartyCookies: WebViewThirdPartyCookies;

  /**
   * How much of a page's address another origin gets.
   */
  public readonly referrer: WebViewReferrer;

  /**
   * Whether a link's `ping` is sent when the person follows the link.
   */
  public readonly hyperlinkAuditing: boolean;

  /**
   * Whether pages are told that the person asks them not to sell or share their data, with the `Sec-GPC` header and
   * `navigator.globalPrivacyControl`.
   */
  public readonly globalPrivacyControl: boolean;

  /**
   * The host names whose pages, and those of the hosts under them, keep the engine's defaults.
   */
  public readonly exemptSites: readonly string[];

  /**
   * The script that runs before a page's own scripts in the page, its frames of any site and their workers;
   * `null` for none. It runs as the body of a function whose one parameter, `pageOrigin`, is the origin of the view's page.
   * It must not read `self.location` in a worker, which ends the page's process.
   */
  public readonly script: string | null;

  /**
   * Creates the settings.
   *
   * @param thirdPartyCookies Whether third parties' cookies are sent and kept; `Allow` by default.
   * @param referrer How much of a page's address another origin gets; `Default` by default.
   * @param hyperlinkAuditing Whether a link's `ping` is sent; `true` by default.
   * @param globalPrivacyControl Whether pages are told of Global Privacy Control; `false` by default.
   * @param exemptSites The sites that keep the defaults, at most 1000; none by default.
   * @param script The script that runs in every frame, at most 1,048,576 characters; `null` by default. The module's `webViews.json`
   * must declare `privacy.script` for it.
   * @throws ArgumentException synchronously when there are too many exempt sites, one isn't a host name in lower case, or the script
   * is too long.
   *
   * @example
   * ```ts
   * import { WebViewPrivacy, WebViewReferrer, WebViewThirdPartyCookies } from "@noldova/desktop.protocol";
   *
   * export const privacy: WebViewPrivacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block, WebViewReferrer.OriginAcrossOrigins, false, true, ["example.com"]);
   * ```
   */
  public constructor(thirdPartyCookies?: WebViewThirdPartyCookies, referrer?: WebViewReferrer, hyperlinkAuditing?: boolean, globalPrivacyControl?: boolean, exemptSites?: readonly string[], script?: string | null);

  /**
   * Reads the settings from their wire form; a field left out keeps its default.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The settings.
   * @throws JsonException synchronously when the value is not valid settings.
   *
   * @example
   * ```ts
   * import { WebViewPrivacy } from "@noldova/desktop.protocol";
   *
   * export const privacy: WebViewPrivacy = WebViewPrivacy.fromJson({ thirdPartyCookies: "Block" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewPrivacy;

  /**
   * Writes the settings in their wire form.
   *
   * @returns The settings' JSON object, with every field, and the script only when there is one.
   *
   * @example
   * ```ts
   * import { WebViewPrivacy } from "@noldova/desktop.protocol";
   *
   * export const json = new WebViewPrivacy().toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * One request of a web view's page, which the module's filter judges, in `desktop.webViewFilterRequests`. It holds no headers,
 * cookies, body or network address.
 */
export declare class WebViewRequest {
  /**
   * The view's id.
   */
  public readonly viewId: string;

  /**
   * The request's address.
   */
  public readonly url: string;

  /**
   * What the page asks it for.
   */
  public readonly resourceType: WebViewResourceType;

  /**
   * The origin of the view's page, `"null"` for a page without one and while the engine hasn't shown a new page in time,
   * never the last page's.
   */
  public readonly pageOrigin: string;

  /**
   * The origin of the document that asks, the page's or a frame's, which for a `SubFrame` is the document that holds the
   * frame; `null`, unknown, when the engine no longer knows it, and while it hasn't shown a page's or a frame's new document in
   * time, never the last document's.
   */
  public readonly frameOrigin: string | null;

  /**
   * Whether the view's pop-up asks, whose page the page's origin then is, rather than the view's own page.
   */
  public readonly isPopUp: boolean;

  /**
   * Creates the request.
   *
   * @param viewId The view's id.
   * @param url The request's address.
   * @param resourceType What the page asks it for.
   * @param pageOrigin The origin of the view's page.
   * @param frameOrigin The origin of the document that asks; `null` by default.
   * @param isPopUp Whether the view's pop-up asks; `false` by default.
   * @throws ArgumentException synchronously when a text is blank.
   *
   * @example
   * ```ts
   * import { WebViewRequest, WebViewResourceType } from "@noldova/desktop.protocol";
   *
   * export const request: WebViewRequest = new WebViewRequest("1", "https://ads.example/ad.js", WebViewResourceType.Script, "https://example.com", "https://example.com");
   * ```
   */
  public constructor(viewId: string, url: string, resourceType: WebViewResourceType, pageOrigin: string, frameOrigin?: string | null, isPopUp?: boolean);

  /**
   * Reads a request from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The request.
   * @throws JsonException synchronously when the value is not a valid request.
   *
   * @example
   * ```ts
   * import { WebViewRequest } from "@noldova/desktop.protocol";
   *
   * export const request: WebViewRequest = WebViewRequest.fromJson({ viewId: "1", url: "https://ads.example/ad.js", resourceType: "Script", pageOrigin: "https://example.com" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewRequest;

  /**
   * Writes the request in its wire form.
   *
   * @returns The request's JSON object.
   *
   * @example
   * ```ts
   * import { WebViewRequest, WebViewResourceType } from "@noldova/desktop.protocol";
   *
   * export const json = new WebViewRequest("1", "https://ads.example/ad.js", WebViewResourceType.Script, "https://example.com").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A request's own address without some of its query parameters, which a module's web view filter answers so that the request goes
 * there instead.
 */
export declare class WebViewCutAddress {
  /**
   * The address.
   */
  public readonly url: string;

  /**
   * Creates the cut address.
   *
   * @param url The address.
   * @throws ArgumentException synchronously when the address is blank.
   *
   * @example
   * ```ts
   * import { WebViewCutAddress } from "@noldova/desktop.protocol";
   *
   * export const address: WebViewCutAddress = new WebViewCutAddress("https://example.com/?page=2");
   * ```
   */
  public constructor(url: string);

  /**
   * Reads a cut address from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The cut address.
   * @throws JsonException synchronously when the value is not a valid cut address.
   *
   * @example
   * ```ts
   * import { WebViewCutAddress } from "@noldova/desktop.protocol";
   *
   * export const address: WebViewCutAddress = WebViewCutAddress.fromJson({ url: "https://example.com/" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewCutAddress;

  /**
   * Says whether this is another address without one or more of its query parameters and the same in everything else: the scheme,
   * the host, the port, the path, the part after `#`, and the other parameters, as they are written and in their order.
   *
   * @param url The other address.
   * @returns Whether only parameters are missing; `false` for an address that isn't `http:` or `https:`.
   *
   * @example
   * ```ts
   * import { WebViewCutAddress } from "@noldova/desktop.protocol";
   *
   * export const isCut: boolean = new WebViewCutAddress("https://example.com/?page=2").isCutOf("https://example.com/?page=2&click=1");
   * ```
   */
  public isCutOf(url: string): boolean;

  /**
   * Writes the cut address in its wire form.
   *
   * @returns The address's JSON object.
   *
   * @example
   * ```ts
   * import { WebViewCutAddress } from "@noldova/desktop.protocol";
   *
   * export const json = new WebViewCutAddress("https://example.com/").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A page a web view is about to load, for which the module's filter may give an injection, in `desktop.webViewInjectRequest`.
 */
export declare class WebViewDocument {
  /**
   * The view's id.
   */
  public readonly viewId: string;

  /**
   * The page's address.
   */
  public readonly url: string;

  /**
   * Whether the view's pop-up loads the page, rather than the view itself.
   */
  public readonly isPopUp: boolean;

  /**
   * Creates the document.
   *
   * @param viewId The view's id.
   * @param url The page's address.
   * @param isPopUp Whether the view's pop-up loads the page; `false` by default.
   * @throws ArgumentException synchronously when a text is blank.
   *
   * @example
   * ```ts
   * import { WebViewDocument } from "@noldova/desktop.protocol";
   *
   * export const page: WebViewDocument = new WebViewDocument("1", "https://example.com/");
   * ```
   */
  public constructor(viewId: string, url: string, isPopUp?: boolean);

  /**
   * Reads a document from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The document.
   * @throws JsonException synchronously when the value is not a valid document.
   *
   * @example
   * ```ts
   * import { WebViewDocument } from "@noldova/desktop.protocol";
   *
   * export const page: WebViewDocument = WebViewDocument.fromJson({ viewId: "1", url: "https://example.com/" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewDocument;

  /**
   * Writes the document in its wire form.
   *
   * @returns The document's JSON object.
   *
   * @example
   * ```ts
   * import { WebViewDocument } from "@noldova/desktop.protocol";
   *
   * export const json = new WebViewDocument("1", "https://example.com/").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * What a module's filter puts in a page of its web view, the answer to `desktop.webViewInjectRequest`.
 */
export declare class WebViewInjection {
  /**
   * The page's extra styles, which the page can't override or remove, or `null` for none.
   */
  public readonly styles: string | null;

  /**
   * The JavaScript that runs in the page's own world before the page's scripts, in the page and in its frames of the same
   * origin, or `null` for none.
   */
  public readonly script: string | null;

  /**
   * Creates the injection.
   *
   * @param styles The styles, at most 1,048,576 characters, or `null`.
   * @param script The script, at most 1,048,576 characters; `null` by default.
   * @throws ArgumentException synchronously when either is longer.
   *
   * @example
   * ```ts
   * import { WebViewInjection } from "@noldova/desktop.protocol";
   *
   * export const injection: WebViewInjection = new WebViewInjection(".ad { display: none !important; }");
   * ```
   */
  public constructor(styles: string | null, script?: string | null);

  /**
   * Reads an injection from its wire form; a field left out is `null`.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The injection.
   * @throws JsonException synchronously when the value is not a valid injection.
   *
   * @example
   * ```ts
   * import { WebViewInjection } from "@noldova/desktop.protocol";
   *
   * export const injection: WebViewInjection = WebViewInjection.fromJson({ styles: ".ad { display: none !important; }" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewInjection;

  /**
   * Writes the injection in its wire form.
   *
   * @returns The injection's JSON object, with the fields that aren't `null`.
   *
   * @example
   * ```ts
   * import { WebViewInjection } from "@noldova/desktop.protocol";
   *
   * export const json = new WebViewInjection(null, "globalThis.isFixed = true;").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The browser a module's web views present to sites, the `browser` of its `webViews.json`: their pages get the user agent other Chromium
 * browsers send, which ends with this name and version and names neither the app nor Electron.
 */
export declare class WebViewBrowser {
  /**
   * The product's name, letters and digits only, such as `SampleBrowser`.
   */
  public readonly name: string;

  /**
   * The product's version, numbers and dots only, such as `1.2.3`.
   */
  public readonly version: string;

  /**
   * Creates the browser.
   *
   * @param name The product's name, letters and digits only.
   * @param version The product's version, numbers and dots only, with a number at each end.
   * @throws ArgumentException synchronously when the name or the version is empty or has another character, or the version starts or ends with a
   * dot or has two dots in a row.
   *
   * @example
   * ```ts
   * import { WebViewBrowser } from "@noldova/desktop.protocol";
   *
   * export const browser: WebViewBrowser = new WebViewBrowser("SampleBrowser", "1.2.3");
   * ```
   */
  public constructor(name: string, version: string);

  /**
   * Reads the browser from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The browser.
   * @throws JsonException synchronously when the value is not a valid browser.
   *
   * @example
   * ```ts
   * import { WebViewBrowser } from "@noldova/desktop.protocol";
   *
   * export const browser: WebViewBrowser = WebViewBrowser.fromJson({ name: "SampleBrowser", version: "1.2.3" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewBrowser;

  /**
   * Writes the browser in its wire form.
   *
   * @returns The browser's JSON object.
   *
   * @example
   * ```ts
   * import { WebViewBrowser } from "@noldova/desktop.protocol";
   *
   * export const json = new WebViewBrowser("SampleBrowser", "1.2.3").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A module's `webViews.json`: the debugging calls its runtime part may send
 * its web views, the events it reads from them, and the keys its pane takes
 * from them. Only a module that declares it opens web views.
 */
export declare class WebViewDeclaration {
  /**
   * The methods, each named once.
   */
  public readonly methods: readonly WebViewMethod[];

  /**
   * The events, each a debugging protocol domain, a dot and a name, named
   * once.
   */
  public readonly events: readonly string[];

  /**
   * The keys the module's pane takes from its views, each named once.
   */
  public readonly keys: readonly WebViewKey[];

  /**
   * Whether the module takes its views' new-window requests as
   * `NewWindowRequested` events; the host refuses them otherwise.
   */
  public readonly newWindows: boolean;

  /**
   * The keys the module's pane takes from its views only while their page
   * loads, such as `Escape` to stop it, each named once across these and
   * `keys`.
   */
  public readonly loadingKeys: readonly WebViewKey[];

  /**
   * The keys the module's pane watches in its views without taking them, at
   * most four, none of them also in `keys` or `loadingKeys`.
   */
  public readonly watchedKeys: readonly WebViewWatchedKey[];

  /**
   * What the module's filter does to its views' pages, or `null` when it has
   * none.
   */
  public readonly filter: WebViewFilterDeclaration | null;

  /**
   * What the module asks of its views' privacy, or `null` when it asks for
   * nothing.
   */
  public readonly privacy: WebViewPrivacyDeclaration | null;

  /**
   * Whether a script's `window.open` that asks for a popup, on the person's
   * own press and without `noopener`, opens a small window of the host's that
   * keeps its tie to the page; such requests go the `newWindows` way
   * otherwise.
   */
  public readonly popUps: boolean;

  /**
   * The browser the module's views present to sites, or `null` when they send
   * the engine's own user agent, which names the app and Electron.
   */
  public readonly browser: WebViewBrowser | null;

  /**
   * Whether the person can give the module's pages files, by a page's own
   * file button or by dropping them on the page; the host refuses both
   * otherwise.
   */
  public readonly fileUploads: boolean;

  /**
   * What the module's pages may ask the person for; the host refuses
   * everything else without a question.
   */
  public readonly permissions: readonly WebViewPermission[];

  /**
   * Whether the module's pane moves through its pages when the person presses
   * the mouse's back and forward buttons or the history keys in it; Desktop
   * then sends the pane `History` events and leaves it those keys.
   */
  public readonly history: boolean;

  /**
   * Whether Desktop draws its Picture in picture button on a playing video of
   * the module's pages while the person points at it.
   */
  public readonly videoButton: boolean;

  /**
   * Whether the module shows the person that a page waits for a security key
   * and lets them cancel; the host refuses such a request at once otherwise,
   * except on Windows, which shows its own window.
   */
  public readonly securityKeys: boolean;

  /** The only profile in which the designated browser module can open saved pages, or `null` to disable them. */
  public readonly savedPageProfile: string | null;

  /** Whether an invalid profile disabled saved pages when the declaration was read. */
  public readonly hasInvalidSavedPageProfile: boolean;

  /**
   * Whether two fingers that move apart on a Mac's trackpad magnify the
   * module's pages.
   */
  public readonly magnify: boolean;

  /**
   * Whether a link the person presses on the module's pages can open an app,
   * such as the one for mail; the host refuses every such link otherwise.
   */
  public readonly appLinks: boolean;

  /**
   * Whether the module asks the person for the name and password a site or a
   * proxy wants, in an app without agents; the host refuses each such request
   * otherwise.
   */
  public readonly signIns: boolean;

  /**
   * Creates the declaration.
   *
   * @param methods The methods; none by default.
   * @param events The events; none by default.
   * @param keys The keys; none by default.
   * @param newWindows Whether the module takes new-window requests; `false`
   * by default.
   * @param loadingKeys The loading keys; none by default.
   * @param watchedKeys The watched keys; none by default.
   * @param filter What the module's filter does; `null`, for none, by default.
   * @param privacy What the module asks of its views' privacy; `null`, for
   * nothing, by default.
   * @param popUps Whether a page's popup request opens a pop-up window tied to
   * it; `false` by default.
   * @param browser The browser the module's views present to sites; `null`,
   * for the engine's own user agent, by default.
   * @param fileUploads Whether the person can give a page files; `false` by
   * default.
   * @param permissions What the pages may ask the person for; nothing by
   * default.
   * @param history Whether the pane takes the mouse's side buttons and the
   * history keys; `false` by default.
   * @param videoButton Whether a video the person points at gets the Picture
   * in picture button; `false` by default.
   * @param securityKeys Whether the module shows the person that a page waits
   * for a security key; `false` by default.
   * @param savedPageProfile The profile for saved web pages, or `null` by default.
   * @param magnify Whether two fingers magnify the pages; `true` by default.
   * @param appLinks Whether a link can open an app; `false` by default.
   * @param signIns Whether the module asks for the name and password a site
   * wants; `false` by default.
   * @throws ArgumentException synchronously when a method or an event is
   * named twice, an event is not a domain, a dot and a name, a key is named
   * twice across `keys` and `loadingKeys`, a platform's key belongs to two of
   * them, `keys` holds a loading key, there are more than 32 keys in all, or
   * a watched key shares a name or a key with another key, there are more
   * than four watched keys, or a permission is named twice.
   *
   * @example
   * ```ts
   * import { WebViewDeclaration, WebViewMethod } from "@noldova/desktop.protocol";
   *
   * export const declaration: WebViewDeclaration = new WebViewDeclaration([new WebViewMethod("Page.enable")], ["Page.loadEventFired"]);
   * ```
   */
  public constructor(methods?: readonly WebViewMethod[], events?: readonly string[], keys?: readonly WebViewKey[], newWindows?: boolean, loadingKeys?: readonly WebViewKey[],
    watchedKeys?: readonly WebViewWatchedKey[], filter?: WebViewFilterDeclaration | null, privacy?: WebViewPrivacyDeclaration | null, popUps?: boolean,
    browser?: WebViewBrowser | null, fileUploads?: boolean, permissions?: readonly WebViewPermission[], history?: boolean, videoButton?: boolean,
    securityKeys?: boolean, savedPageProfile?: string | null, magnify?: boolean, appLinks?: boolean, signIns?: boolean);

  /**
   * Reads a declaration from its wire form; every field is optional.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The declaration.
   * @throws JsonException synchronously when the value is not a valid
   * declaration, or has a field a declaration doesn't have.
   *
   * @example
   * ```ts
   * import { WebViewDeclaration } from "@noldova/desktop.protocol";
   *
   * export const declaration: WebViewDeclaration = WebViewDeclaration.fromJson({ methods: [{ name: "Page.enable" }] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewDeclaration;

  /**
   * Whether a call is one the module declares, with its parameters as the
   * declaration allows.
   *
   * @param method The method, such as `Page.captureScreenshot`.
   * @param parameters The call's parameters.
   * @returns True when the declaration allows the call.
   *
   * @example
   * ```ts
   * import { WebViewDeclaration } from "@noldova/desktop.protocol";
   *
   * export const isAllowed: boolean = new WebViewDeclaration().allows("Page.enable", {});
   * ```
   */
  public allows(method: string, parameters: unknown): boolean;

  /**
   * Whether the module reads an event.
   *
   * @param method The event, such as `Page.loadEventFired`.
   * @returns True when the declaration names it.
   *
   * @example
   * ```ts
   * import { WebViewDeclaration } from "@noldova/desktop.protocol";
   *
   * export const isRead: boolean = new WebViewDeclaration([], ["Page.loadEventFired"]).allowsEvent("Page.loadEventFired");
   * ```
   */
  public allowsEvent(method: string): boolean;

  /**
   * The declared key a press is on a platform, a loading key among them only
   * while the view's page loads.
   *
   * @param stroke The press.
   * @param platform The platform, as Node.js names it, such as `darwin`.
   * @param isLoading Whether the view's page is loading; `false` by default.
   * @returns The key's name, or `null` when the press is none of them.
   *
   * @example
   * ```ts
   * import type { IKeyStroke, WebViewDeclaration } from "@noldova/desktop.protocol";
   *
   * export function nameOnMacOS(declaration: WebViewDeclaration, stroke: IKeyStroke): string | null {
   *   return declaration.findKey(stroke, "darwin");
   * }
   *
   * export function nameWhileLoading(declaration: WebViewDeclaration, stroke: IKeyStroke): string | null {
   *   return declaration.findKey(stroke, "linux", true);
   * }
   * ```
   */
  public findKey(stroke: IKeyStroke, platform: string, isLoading?: boolean): string | null;

  /**
   * Finds the watched key a press is one of.
   *
   * @param stroke The press.
   * @param platform The platform, as Node.js names it, such as `win32`.
   * @returns The watched key, or null when the press is none of them.
   *
   * @example
   * ```ts
   * import type { IKeyStroke, WebViewDeclaration, WebViewWatchedKey } from "@noldova/desktop.protocol";
   *
   * export function watched(declaration: WebViewDeclaration, stroke: IKeyStroke): WebViewWatchedKey | null {
   *   return declaration.findWatchedKey(stroke, "linux");
   * }
   * ```
   */
  public findWatchedKey(stroke: IKeyStroke, platform: string): WebViewWatchedKey | null;

  /**
   * Writes the declaration in its wire form.
   *
   * @returns The declaration's JSON object, with all three fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewDeclaration } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WebViewDeclaration().toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The view or document a web view shows in: the name of one of its module's own views or documents, `<id>.<name>`, and
 * the document's instance when it has one.
 */
export declare class WebViewPane {
  /**
   * The view's or the document's name.
   */
  public readonly name: QualifiedName;

  /**
   * The document's instance, or `null` for a view.
   */
  public readonly instance: string | null;

  /**
   * Creates the pane.
   *
   * @param name The view's or the document's name.
   * @param instance The document's instance, not whitespace only, or `null`, the default.
   * @throws ArgumentException synchronously when the instance is whitespace only.
   *
   * @example
   * ```ts
   * import { QualifiedName, WebViewPane } from "@noldova/desktop.protocol";
   *
   * export const pane: WebViewPane = new WebViewPane(QualifiedName.parse("browser.pane"));
   * ```
   */
  public constructor(name: QualifiedName, instance?: string | null);

  /**
   * Reads a pane from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The pane.
   * @throws JsonException synchronously when the value is not a valid pane.
   *
   * @example
   * ```ts
   * import { WebViewPane } from "@noldova/desktop.protocol";
   *
   * export const pane: WebViewPane = WebViewPane.fromJson({ name: "notes.page", instance: "a1" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewPane;

  /**
   * Whether another pane is the same view or the same document's instance.
   *
   * @param other The other pane.
   * @returns True when both name the same pane.
   *
   * @example
   * ```ts
   * import { WebViewPane } from "@noldova/desktop.protocol";
   *
   * export const isSame: boolean = WebViewPane.fromJson({ name: "browser.pane" }).equals(WebViewPane.fromJson({ name: "browser.pane" }));
   * ```
   */
  public equals(other: WebViewPane): boolean;

  /**
   * Writes the pane in its wire form, leaving out a missing instance.
   *
   * @returns The pane's JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewPane } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = WebViewPane.fromJson({ name: "browser.pane" }).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * An open web view: its id, the module that owns it, its pane and its profile's key.
 */
export declare class WebViewInfo {
  /**
   * The view's id, which the host gives it.
   */
  public readonly id: string;

  /**
   * The id of the module that owns the view.
   */
  public readonly module: string;

  /**
   * The view's pane, one of the module's own.
   */
  public readonly pane: WebViewPane;

  /**
   * The key of the view's profile.
   */
  public readonly profileKey: string;

  /**
   * Creates the information.
   *
   * @param id The view's id; not whitespace only.
   * @param module The module's id, which owns the pane.
   * @param pane The pane.
   * @param profileKey The profile's key, `^[a-z0-9][a-z0-9-]{0,63}$`.
   * @throws ArgumentException synchronously when the id is blank, the module is not the pane's owner, or the key is invalid.
   *
   * @example
   * ```ts
   * import { QualifiedName, WebViewInfo, WebViewPane } from "@noldova/desktop.protocol";
   *
   * export const info: WebViewInfo = new WebViewInfo("1", "browser", new WebViewPane(QualifiedName.parse("browser.pane")), "workspace-1");
   * ```
   */
  public constructor(id: string, module: string, pane: WebViewPane, profileKey: string);

  /**
   * Reads the information from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The information.
   * @throws JsonException synchronously when the value is not valid information about a view.
   *
   * @example
   * ```ts
   * import { WebViewInfo } from "@noldova/desktop.protocol";
   *
   * export const info: WebViewInfo = WebViewInfo.fromJson({ id: "1", module: "browser", pane: { name: "browser.pane" }, profileKey: "workspace-1" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewInfo;

  /**
   * Writes the information in its wire form.
   *
   * @returns Its JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewInfo } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = WebViewInfo.fromJson({ id: "1", module: "browser", pane: { name: "browser.pane" }, profileKey: "a" }).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * How a view answered a load, a move through its history, a reload or a stop, as the window bridge and the runtime's
 * controls return it; a refusal carries the origin the check refused and says whether only its name was the reason, and no other answer does.
 */
export declare class WebViewNavigation {
  /**
   * The answer's kind.
   */
  public readonly kind: WebViewNavigationKind;

  /**
   * The refused origin, or `null`.
   */
  public readonly origin: string | null;

  /**
   * Whether the view may open the refused site, but its name wasn't found or leads to this computer or its network, as `isUnreachable` of a
   * `NavigationRefused` event says; an answer without it reads as `false`.
   */
  public readonly isUnreachable: boolean;

  /**
   * Whether a proxy was the reason: the person opened a name of the local network, which opens only without one. An answer without it reads as
   * `false`.
   */
  public readonly isProxied: boolean;

  /**
   * The number of the load this call started, from 1 and growing within the view, which `load` of a `State` event names once a page of that load
   * shows; `null` when the call started none, such as a stop, an address overtaken by a later one or a move within the page, and when the
   * view couldn't tell.
   */
  public readonly load: number | null;

  /**
   * Whether the app itself uses the address's port, so a name or this computer's own address doesn't open there, in an app without agents.
   * An answer without it reads as `false`.
   */
  public readonly isAppPort: boolean;

  /**
   * Whether a direct lookup found only addresses on the network and the exact origin needs the person's approval.
   */
  public readonly isOnNetwork: boolean;

  /**
   * Creates the answer.
   *
   * @param kind The kind.
   * @param origin The refused origin, for a refusal only; `null` by default.
   * @param isUnreachable Whether the view may open the site and only its name was the reason, for a refusal only; `false` by default.
   * @param isProxied Whether a proxy was the reason, for an unreachable site only; `false` by default.
   * @param load The number of the load the call started, for a started one only; `null` by default.
   * @param isAppPort Whether the app uses the address's port itself, for a refused site that isn't unreachable only; `false` by default.
   * @param isOnNetwork Whether the unreachable site needs network approval. Defaults to false.
   * @throws ArgumentException synchronously when a refusal lacks its origin, another kind has one, is unreachable or names the app's port, a
   * site that isn't unreachable is proxied, an unreachable one names the app's port, `isOnNetwork` comes without `isUnreachable` or with
   * `isProxied`, or a load isn't a whole number from 1 or comes with another kind than `Started`.
   *
   * @example
   * ```ts
   * import { WebViewNavigation, WebViewNavigationKind } from "@noldova/desktop.protocol";
   *
   * export const answer: WebViewNavigation = new WebViewNavigation(WebViewNavigationKind.Refused, "https://example.net");
   * ```
   */
  public constructor(kind: WebViewNavigationKind, origin?: string | null, isUnreachable?: boolean, isProxied?: boolean, load?: number | null,
    isAppPort?: boolean, isOnNetwork?: boolean);

  /**
   * Reads an answer from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The answer.
   * @throws JsonException synchronously when the value is not a valid answer.
   *
   * @example
   * ```ts
   * import { WebViewNavigation } from "@noldova/desktop.protocol";
   *
   * export const answer: WebViewNavigation = WebViewNavigation.fromJson({ kind: "Started" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewNavigation;

  /**
   * Writes the answer in its wire form.
   *
   * @returns The answer's JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewNavigation, WebViewNavigationKind } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WebViewNavigation(WebViewNavigationKind.NoHistory).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The context of a menu the person asked for in a web view, as the host reports it in a `ContextMenu` event: what is under the menu and what can be done there.
 */
export declare class WebViewContextMenu {
  /**
   * The menu's number in its view, from 1; an action names it, and the host runs one only for the view's last menu, and only once.
   */
  public readonly number: number;

  /**
   * The menu's horizontal position in the window's page, from its left edge, in device-independent pixels whatever the window's or the page's zoom.
   */
  public readonly x: number;

  /**
   * The menu's vertical position in the window's page, from its top edge, in device-independent pixels whatever the window's or the page's zoom.
   */
  public readonly y: number;

  /**
   * Whether the keyboard asked for the menu, so it takes the focus on its first command.
   */
  public readonly isKeyboard: boolean;

  /**
   * The page's address.
   */
  public readonly page: string;

  /**
   * The address of the frame the menu opened in, or `null` for the page itself.
   */
  public readonly frame: string | null;

  /**
   * The address of the link under the menu, or `null` when there is none or it is longer than 32,768 characters.
   */
  public readonly link: string | null;

  /**
   * The link's text, empty when there is none; at most 16,384 characters.
   */
  public readonly linkText: string;

  /**
   * The kind of media under the menu, or `null` when there is none.
   */
  public readonly media: WebViewMenuMedia | null;

  /**
   * The media's address, or `null` when it has none or it is longer than 32,768 characters.
   */
  public readonly mediaAddress: string | null;

  /**
   * The selected text, empty when there is none; at most 16,384 characters.
   */
  public readonly selection: string;

  /**
   * Whether the menu opened on a field the person can type in.
   */
  public readonly isEditable: boolean;

  /**
   * The misspelled word under the menu, or `null` when there is none.
   */
  public readonly word: string | null;

  /**
   * The replacements the spell checker suggests for the word, best first.
   */
  public readonly suggestions: readonly string[];

  /**
   * What the host offers to do in the page for this menu.
   */
  public readonly actions: readonly WebViewMenuAction[];

  /**
   * Creates the context.
   *
   * @param number The menu's number in its view, from 1.
   * @param x The menu's horizontal position in the window's page, from its left edge, in device-independent pixels whatever the window's or the page's zoom.
   * @param y The menu's vertical position in the window's page, from its top edge, in device-independent pixels whatever the window's or the page's zoom.
   * @param isKeyboard Whether the keyboard asked for the menu, so it takes the focus on its first command.
   * @param page The page's address.
   * @param frame The address of the frame the menu opened in, or `null` for the page itself.
   * @param link The address of the link under the menu, or `null` when there is none or it is longer than 32,768 characters.
   * @param linkText The link's text, empty when there is none; at most 16,384 characters.
   * @param media The kind of media under the menu, or `null` when there is none.
   * @param mediaAddress The media's address, or `null` when it has none or it is longer than 32,768 characters.
   * @param selection The selected text, empty when there is none; at most 16,384 characters.
   * @param isEditable Whether the menu opened on a field the person can type in.
   * @param word The misspelled word under the menu, or `null` when there is none.
   * @param suggestions The replacements the spell checker suggests for the word, best first.
   * @param actions What the host offers to do in the page for this menu.
   * @throws ArgumentException synchronously when the number is not a whole number from 1, the point is not two whole numbers, a media address or suggestions come without media or a word,
   * the word is empty, or an action repeats.
   *
   * @example
   * ```ts
   * import { WebViewContextMenu, WebViewMenuAction } from "@noldova/desktop.protocol";
   *
   * export const menu: WebViewContextMenu = new WebViewContextMenu(1, 40, 60, false, "https://example.com/", null,
   *   "https://example.com/next", "Next", null, null, "", false, null, [], [WebViewMenuAction.SelectAll]);
   * ```
   */
  public constructor(number: number, x: number, y: number, isKeyboard: boolean, page: string, frame: string | null, link: string | null, linkText: string,
    media: WebViewMenuMedia | null, mediaAddress: string | null, selection: string, isEditable: boolean, word: string | null, suggestions: readonly string[],
    actions: readonly WebViewMenuAction[]);

  /**
   * Reads a context from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The context.
   * @throws JsonException synchronously when the value is not a valid context.
   *
   * @example
   * ```ts
   * import { WebViewContextMenu } from "@noldova/desktop.protocol";
   *
   * export const menu: WebViewContextMenu = WebViewContextMenu.fromJson({
   *   number: 1, x: 40, y: 60, isKeyboard: false, page: "https://example.com/", linkText: "", selection: "text", isEditable: false, suggestions: [], actions: ["Copy"]
   * });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewContextMenu;

  /**
   * Writes the context in its wire form.
   *
   * @returns The context's JSON object, without the fields that are `null`.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import type { WebViewContextMenu } from "@noldova/desktop.protocol";
   *
   * export function write(menu: WebViewContextMenu): JsonObject {
   *   return menu.toJson();
   * }
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The zoom a web view's pages open at, and that of each host that has its own.
 */
export declare class WebViewZooms {
  /**
   * The zoom of a page whose host has none of its own, which the person's reset keys go back to, as a factor, 1 for 100%.
   */
  public readonly usual: number;

  /**
   * The zoom of each host that has its own, by its exact host name; `null` when the view keeps one zoom across its navigations.
   */
  public readonly hosts: ReadonlyMap<string, number> | null;

  /**
   * Creates the zooms.
   *
   * @param usual The zoom of a page whose host has none of its own, from 0.25 to 5.
   * @param hosts The zoom of each host that has its own, at most 5000 of them; `null`, the default, keeps one zoom across the view's navigations.
   * @throws ArgumentException synchronously for a zoom outside its limits, a text that isn't exactly a host name, or too many hosts.
   *
   * @example
   * ```ts
   * import { WebViewZooms } from "@noldova/desktop.protocol";
   *
   * export const zooms: WebViewZooms = new WebViewZooms(1, new Map([["docs.example.com", 1.25]]));
   * ```
   */
  public constructor(usual: number, hosts?: ReadonlyMap<string, number> | null);

  /**
   * Reads the zooms from their wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The zooms.
   * @throws JsonException synchronously when the value isn't valid zooms.
   *
   * @example
   * ```ts
   * import { WebViewZooms } from "@noldova/desktop.protocol";
   *
   * export const zooms: WebViewZooms = WebViewZooms.fromJson({ usual: 1, hosts: { "docs.example.com": 1.25 } });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewZooms;

  /**
   * Finds the zoom a page of a host opens at.
   *
   * @param host The page's host name.
   * @returns The host's own zoom, or the usual one.
   *
   * @example
   * ```ts
   * import type { WebViewZooms } from "@noldova/desktop.protocol";
   *
   * export function isLarger(zooms: WebViewZooms, host: string): boolean {
   *   return zooms.zoomOf(host) > zooms.usual;
   * }
   * ```
   */
  public zoomOf(host: string): number;

  /**
   * Writes the zooms in their wire form.
   *
   * @returns The JSON object, without `hosts` when there are none to follow.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import type { WebViewZooms } from "@noldova/desktop.protocol";
   *
   * export function write(zooms: WebViewZooms): JsonObject {
   *   return zooms.toJson();
   * }
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * An account a security key holds for a site, for the person to pick from.
 */
export declare class WebViewKeyAccount {
  /**
   * The account's ID, which the answer names.
   */
  public readonly id: string;

  /**
   * The name the site gave the account, at most 200 characters; it is the
   * site's text, and empty when the key keeps none.
   */
  public readonly name: string;

  /**
   * Creates the account.
   *
   * @param id The account's ID.
   * @param name The name the site gave it.
   * @throws ArgumentException synchronously when the ID is blank or the name
   * is longer than 200 characters.
   *
   * @example
   * ```ts
   * import { WebViewKeyAccount } from "@noldova/desktop.protocol";
   *
   * export const account: WebViewKeyAccount = new WebViewKeyAccount("AQID", "ada@example.com");
   * ```
   */
  public constructor(id: string, name: string);

  /**
   * Reads the account from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The account.
   * @throws JsonException synchronously when the value isn't a valid account.
   *
   * @example
   * ```ts
   * import { WebViewKeyAccount } from "@noldova/desktop.protocol";
   *
   * export const account: WebViewKeyAccount = WebViewKeyAccount.fromJson({ id: "AQID", name: "ada@example.com" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewKeyAccount;

  /**
   * Writes the account in its wire form.
   *
   * @returns Its JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import type { WebViewKeyAccount } from "@noldova/desktop.protocol";
   *
   * export function write(account: WebViewKeyAccount): JsonObject {
   *   return account.toJson();
   * }
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Text of a module that the person hasn't saved yet, as Noldova Desktop Sample keeps it on the device when a quit can't wait for the module.
 */
export declare class KeptText {
  /**
   * What the module finds the text by, such as a chat's id: 1 to 200 characters. Text kept later under the same key replaces it.
   */
  public readonly key: string;

  /**
   * What the text is, as the person reads it at the start of a sentence, such as `Your unsent message in “Release notes”`: 1 to 500 characters.
   */
  public readonly name: string;

  /**
   * The text itself, at most 1,000,000 characters.
   */
  public readonly text: string;

  /**
   * Whether files belong to the text; they aren't kept, and the person is told so.
   */
  public readonly hasFiles: boolean;

  /**
   * Creates the kept text.
   *
   * @param key What the module finds the text by.
   * @param name What the text is, as the person reads it at the start of a sentence.
   * @param text The text.
   * @param hasFiles Whether files belong to it; `false` by default.
   * @throws ArgumentException synchronously when the key or the name is blank or too long, or the text is too long.
   *
   * @example
   * ```ts
   * import { KeptText } from "@noldova/desktop.protocol";
   *
   * export const kept: KeptText = new KeptText("chat-1", "Your unsent message in “Release notes”", "Hello");
   * ```
   */
  public constructor(key: string, name: string, text: string, hasFiles?: boolean);

  /**
   * Reads the kept text from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The kept text.
   * @throws JsonException synchronously when the value isn't a valid kept text.
   *
   * @example
   * ```ts
   * import { KeptText } from "@noldova/desktop.protocol";
   *
   * export const kept: KeptText = KeptText.fromJson({ key: "chat-1", name: "Your unsent message", text: "Hello", hasFiles: false });
   * ```
   */
  public static fromJson(value: unknown, path?: string): KeptText;

  /**
   * Writes the kept text in its wire form.
   *
   * @returns Its JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { KeptText } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new KeptText("chat-1", "Your unsent message", "Hello").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * What the person chose for one permission of one site.
 */
export declare class WebViewSitePermission {
  /**
   * The site's exact origin, such as `https://example.com`.
   */
  public readonly origin: string;

  /**
   * The permission.
   */
  public readonly permission: WebViewPermission;

  /**
   * What the person chose.
   */
  public readonly setting: WebViewPermissionSetting;

  /**
   * Creates the choice.
   *
   * @param origin The site's exact origin.
   * @param permission The permission.
   * @param setting What the person chose.
   * @throws ArgumentException synchronously when the origin isn't exactly an origin.
   *
   * @example
   * ```ts
   * import { WebViewPermission, WebViewPermissionSetting, WebViewSitePermission } from "@noldova/desktop.protocol";
   *
   * export const choice: WebViewSitePermission = new WebViewSitePermission("https://example.com", WebViewPermission.Camera, WebViewPermissionSetting.Allow);
   * ```
   */
  public constructor(origin: string, permission: WebViewPermission, setting: WebViewPermissionSetting);

  /**
   * Reads the choice from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The choice.
   * @throws JsonException synchronously when the value isn't a valid choice.
   *
   * @example
   * ```ts
   * import { WebViewSitePermission } from "@noldova/desktop.protocol";
   *
   * export const choice: WebViewSitePermission = WebViewSitePermission.fromJson({ origin: "https://example.com", permission: "Camera", setting: "Allow" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewSitePermission;

  /**
   * Writes the choice in its wire form.
   *
   * @returns Its JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewPermission, WebViewPermissionSetting, WebViewSitePermission } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WebViewSitePermission("https://example.com", WebViewPermission.Camera, WebViewPermissionSetting.Block).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * How a view treats its page's downloads, as the window part chose when it opened the view.
 */
export declare class WebViewDownloadRules {
  /**
   * What the view does with a download.
   */
  public readonly choice: WebViewDownloads;

  /**
   * Whether a download the person didn't press for waits until the module allows it.
   */
  public readonly waitsWithoutPress: boolean;

  /**
   * Whether every download is refused until the module's runtime part has given its `WebViewDownloadPermit`.
   */
  public readonly needsPermit: boolean;

  /**
   * Creates the rules.
   *
   * @param choice What the view does with a download; `Refuse` by default.
   * @param waitsWithoutPress Whether a download without a press waits; `false` by default.
   * @param needsPermit Whether the runtime part decides too; `false` by default.
   *
   * @example
   * ```ts
   * import { WebViewDownloadRules, WebViewDownloads } from "@noldova/desktop.protocol";
   *
   * export const rules: WebViewDownloadRules = new WebViewDownloadRules(WebViewDownloads.ToDownloads, true, true);
   * ```
   */
  public constructor(choice?: WebViewDownloads, waitsWithoutPress?: boolean, needsPermit?: boolean);

  /**
   * Reads the rules from their wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The rules.
   * @throws JsonException synchronously when the value isn't valid rules.
   *
   * @example
   * ```ts
   * import { WebViewDownloadRules } from "@noldova/desktop.protocol";
   *
   * export const rules: WebViewDownloadRules = WebViewDownloadRules.fromJson({ choice: "Ask", waitsWithoutPress: true, needsPermit: false });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewDownloadRules;

  /**
   * Writes the rules in their wire form.
   *
   * @returns Their JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewDownloadRules, WebViewDownloads } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WebViewDownloadRules(WebViewDownloads.Ask).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * What the host does with a view's history, as the window part chose when it opened the view.
 */
export declare class WebViewHistoryRules {
  /**
   * The key of the session the host keeps for the view across restarts, or null when it keeps none.
   */
  public readonly sessionKey: string | null;

  /**
   * Whether the host watches the view's form fields, so a copy of its history can have their text.
   */
  public readonly keepsFormText: boolean;

  /**
   * The id of the view whose history the new view starts with: a copy of an open view's, or the one kept of a closed view; null for none.
   */
  public readonly historyOf: string | null;

  /**
   * Whether the host drops what it kept under the session key instead of bringing it back.
   */
  public readonly startsFresh: boolean;

  /**
   * Whether the host keeps the view's history in memory once the view closed, so a later view can have it.
   */
  public readonly keepsClosedHistory: boolean;

  /**
   * The address of the view's first page, by which the host decides whether its sound may start by itself, or null when it has none yet.
   */
  public readonly startAddress: string | null;

  /**
   * Whether the view opens muted, until the module lets it be heard.
   */
  public readonly startsMuted: boolean;

  /**
   * Creates the rules.
   *
   * @param sessionKey The key of the session to keep; none by default.
   * @param keepsFormText Whether a copy of the history can have the text of form fields; `false` by default.
   * @param historyOf The id of the view whose history the new view starts with; none by default.
   * @param startsFresh Whether to drop what is kept under the session key; `false` by default.
   * @param keepsClosedHistory Whether to keep the history once the view closed; `false` by default.
   * @param startAddress The address of the view's first page; none by default.
   * @param startsMuted Whether the view opens muted; `false` by default.
   *
   * @example
   * ```ts
   * import { WebViewHistoryRules } from "@noldova/desktop.protocol";
   *
   * export const rules: WebViewHistoryRules = new WebViewHistoryRules(null, true, "7");
   * ```
   */
  public constructor(sessionKey?: string | null, keepsFormText?: boolean, historyOf?: string | null, startsFresh?: boolean, keepsClosedHistory?: boolean,
    startAddress?: string | null, startsMuted?: boolean);

  /**
   * Reads the rules from their wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The rules.
   * @throws JsonException synchronously when the value isn't valid rules.
   *
   * @example
   * ```ts
   * import { WebViewHistoryRules } from "@noldova/desktop.protocol";
   *
   * export const rules: WebViewHistoryRules = WebViewHistoryRules.fromJson({
   *   sessionKey: null, keepsFormText: true, historyOf: "7", startsFresh: false, keepsClosedHistory: true, startAddress: null, startsMuted: false
   * });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewHistoryRules;

  /**
   * Makes the same rules without the address of the first page, as for a view whose tab doesn't show yet.
   *
   * @returns The rules.
   *
   * @example
   * ```ts
   * import { WebViewHistoryRules } from "@noldova/desktop.protocol";
   *
   * export const rules: WebViewHistoryRules = new WebViewHistoryRules("tab-1").withoutStartAddress();
   * ```
   */
  public withoutStartAddress(): WebViewHistoryRules;

  /**
   * Writes the rules in their wire form.
   *
   * @returns Their JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewHistoryRules } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WebViewHistoryRules("tab-1").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * One download a web view's page started, as the host reports it in a `Download` event and lists it to the window part.
 */
export declare class WebViewDownload {
  /**
   * The download's id, which the host gives it.
   */
  public readonly id: string;

  /**
   * The id of the view whose page started it; the view may have closed since.
   */
  public readonly view: string;

  /**
   * The address it downloads from.
   */
  public readonly address: string;

  /**
   * Its file name.
   */
  public readonly name: string;

  /**
   * The full path it is saved to, or `null` while it isn't known yet.
   */
  public readonly path: string | null;

  /**
   * Its MIME type, empty when the server named none.
   */
  public readonly type: string;

  /**
   * The bytes received so far.
   */
  public readonly received: number;

  /**
   * Its size in bytes, 0 when it isn't known.
   */
  public readonly total: number;

  /**
   * Whether it can resume after a pause.
   */
  public readonly canResume: boolean;

  /**
   * Where it stands.
   */
  public readonly state: WebViewDownloadState;

  /**
   * Why it failed, or `null` when it didn't.
   */
  public readonly reason: string | null;

  /**
   * What made it fail, or, for a paused one, what stopped it by itself, `Stopped` or `DiskFull`; `null` for one that didn't fail and that nothing but the module paused.
   */
  public readonly failure: WebViewDownloadFailure | null;

  /**
   * Creates the download.
   *
   * @param id The download's id.
   * @param view The id of the view whose page started it.
   * @param address The address it downloads from.
   * @param name Its file name.
   * @param path The path it is saved to, or `null` while it isn't known.
   * @param type Its MIME type, or empty.
   * @param received The bytes received so far.
   * @param total Its size in bytes, or 0.
   * @param canResume Whether it can resume after a pause.
   * @param state Where it stands.
   * @param reason Why it failed, for a failed download only; `null` by default.
   * @param failure What made it fail, or stopped a paused one by itself, for a failed or a paused download only; `Stopped` for a failed one by default, `null` for any other.
   * @throws ArgumentException synchronously when the id, view or name is blank, a byte count isn't a whole number of 0 or more, a failed download lacks its
   * reason or its failure, another has a reason, one that is neither failed nor paused has a failure, or a completed download lacks its path.
   *
   * @example
   * ```ts
   * import { WebViewDownload, WebViewDownloadState } from "@noldova/desktop.protocol";
   *
   * export const download: WebViewDownload = new WebViewDownload("1", "7", "https://example.com/a.zip", "a.zip", null, "application/zip", 0, 0, true,
   *   WebViewDownloadState.Progressing);
   * ```
   */
  public constructor(id: string, view: string, address: string, name: string, path: string | null, type: string, received: number, total: number, canResume: boolean,
    state: WebViewDownloadState, reason?: string | null, failure?: WebViewDownloadFailure | null);

  /**
   * Whether it hasn't ended: it is waiting, progressing or paused.
   */
  public get isActive(): boolean;

  /**
   * Reads a download from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The download.
   * @throws JsonException synchronously when the value is not a valid download.
   *
   * @example
   * ```ts
   * import { WebViewDownload } from "@noldova/desktop.protocol";
   *
   * export const download: WebViewDownload = WebViewDownload.fromJson({ id: "1", view: "7", address: "https://example.com/a.zip", name: "a.zip", type: "",
   *   received: 0, total: 0, canResume: false, state: "Paused" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewDownload;

  /**
   * Writes the download in its wire form, without `path`, `reason` or `failure` when they are `null`.
   *
   * @returns Its JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewDownload, WebViewDownloadState } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WebViewDownload("1", "7", "https://example.com/a.zip", "a.zip", "/downloads/a.zip", "", 9, 9, false,
   *   WebViewDownloadState.Completed).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * One event of a web view, as the host reports it to the window part and the runtime part: its module, its view, its
 * kind and exactly the details of that kind, which `WebViewEventKind` lists.
 */
export declare class WebViewEvent {
  /**
   * The id of the module that owns the view.
   */
  public readonly module: string;

  /**
   * The view's id.
   */
  public readonly view: string;

  /**
   * The event's kind.
   */
  public readonly kind: WebViewEventKind;

  /**
   * The details of its kind.
   */
  public readonly details: JsonObject;

  /**
   * Creates the event.
   *
   * @param module The module's id.
   * @param view The view's id; not whitespace only.
   * @param kind The kind.
   * @param details Exactly the details of the kind, each of its type; none by default.
   * @throws ArgumentException synchronously when the module or the view is invalid, or the details don't fit the kind.
   *
   * @example
   * ```ts
   * import { WebViewEvent, WebViewEventKind } from "@noldova/desktop.protocol";
   *
   * export const event: WebViewEvent = new WebViewEvent("browser", "1", WebViewEventKind.Crashed);
   * ```
   */
  public constructor(module: string, view: string, kind: WebViewEventKind, details?: JsonObject);

  /**
   * Reads an event from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The event.
   * @throws JsonException synchronously when the value is not a valid event.
   *
   * @example
   * ```ts
   * import { WebViewEvent } from "@noldova/desktop.protocol";
   *
   * export const event: WebViewEvent = WebViewEvent.fromJson({ module: "browser", view: "1", kind: "Closed" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewEvent;

  /**
   * Writes the event in its wire form, leaving out empty details.
   *
   * @returns The event's JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewEvent, WebViewEventKind } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WebViewEvent("browser", "1", WebViewEventKind.Closed).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Why a call on a web view failed; a protocol failure carries the engine's code and message, and another kind may carry the host's message naming the rule it broke, never a code.
 */
export declare class WebViewFailure {
  /**
   * The failure's kind.
   */
  public readonly kind: WebViewFailureKind;

  /**
   * The engine's code, or `null`.
   */
  public readonly code: number | null;

  /**
   * The engine's message for a protocol failure, the host's message naming the rule for another kind that has one, or `null`.
   */
  public readonly message: string | null;

  /**
   * Creates the failure.
   *
   * @param kind The kind.
   * @param code The engine's code, a whole number, for a protocol failure only; `null` by default.
   * @param message The engine's message for a protocol failure, or the host's message naming the rule for another kind; `null` by default.
   * @throws ArgumentException synchronously when a protocol failure lacks its code or message, or another kind has a code.
   *
   * @example
   * ```ts
   * import { WebViewFailure, WebViewFailureKind } from "@noldova/desktop.protocol";
   *
   * export const failure: WebViewFailure = new WebViewFailure(WebViewFailureKind.Protocol, -32000, "No node with given id found");
   * ```
   */
  public constructor(kind: WebViewFailureKind, code?: number | null, message?: string | null);

  /**
   * Reads a failure from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The failure.
   * @throws JsonException synchronously when the value is not a valid failure.
   *
   * @example
   * ```ts
   * import { WebViewFailure } from "@noldova/desktop.protocol";
   *
   * export const failure: WebViewFailure = WebViewFailure.fromJson({ kind: "TimedOut" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewFailure;

  /**
   * Writes the failure in its wire form.
   *
   * @returns The failure's JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewFailure, WebViewFailureKind } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WebViewFailure(WebViewFailureKind.ViewClosed).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A runtime part's call on its module's web views, which the runtime sends one main process in `desktop.webViewCommand`
 * and the main process answers by its call number. Each action takes its own value, as `WebViewAction` says, and every
 * action but `List`, `ClearProfile`, `SetPrivacy`, `ClearSiteData`, `FindStoredSites` and `RemoveKeptEntries` names a view.
 */
export declare class WebViewCommand {
  /**
   * The call's number, which its answer repeats.
   */
  public readonly call: number;

  /**
   * The id of the module whose runtime part calls.
   */
  public readonly module: string;

  /**
   * What the call asks.
   */
  public readonly action: WebViewAction;

  /**
   * The view's id, or `null` for `List`, `ClearProfile`, `SetPrivacy`, `ClearSiteData`, `FindStoredSites` and `RemoveKeptEntries`.
   */
  public readonly view: string | null;

  /**
   * The action's value, or `null` when it takes none.
   */
  public readonly value: JsonValue;

  /**
   * Creates the command.
   *
   * @param call A positive integer.
   * @param module The module's id.
   * @param action The action.
   * @param view The view's id, or `null`, the default, for `List`, `ClearProfile`, `SetPrivacy`, `ClearSiteData`, `FindStoredSites` and `RemoveKeptEntries`.
   * @param value The action's value: an address of at most 32768 characters for `navigate`, an array of texts or an object with
   * `origins` and `networkSites` arrays for `setAllowedOrigins` and `setPublicNavigation`, a profile key for `clearProfile`, which clears every kind, or an object of `profileKey` and `kinds`, at least one {@link WebViewDataKind} and none twice, and for `send` an object of `method`, `params` and
   * `timeoutMilliseconds` from 1 to 10000; a boolean for `setControlled` and `setFiltered`, an object of `profileKey` and
   * `privacy` for `setPrivacy`, of `profileKey` and `origin` for `clearSiteData` and of `profileKey` and 1 to 100 `origins` for `findStoredSites`; a profile key for `removeKeptEntries`, which takes all of them, or an object of `profileKey` and `entries`, whose `hosts` and `addresses` are 1 to 100 together; `null`, the default, for every other action.
   * @throws ArgumentException synchronously when a field is invalid or the value doesn't fit the action.
   *
   * @example
   * ```ts
   * import { WebViewAction, WebViewCommand } from "@noldova/desktop.protocol";
   *
   * export const command: WebViewCommand = new WebViewCommand(1, "browser", WebViewAction.Navigate, "1", "https://example.com/");
   * ```
   */
  public constructor(call: number, module: string, action: WebViewAction, view?: string | null, value?: JsonValue);

  /**
   * Reads a command from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The command.
   * @throws JsonException synchronously when the value is not a valid command.
   *
   * @example
   * ```ts
   * import { WebViewCommand } from "@noldova/desktop.protocol";
   *
   * export const command: WebViewCommand = WebViewCommand.fromJson({ call: 1, module: "browser", action: "List" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewCommand;

  /**
   * Writes the command in its wire form, leaving out a missing view and value.
   *
   * @returns The command's JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewAction, WebViewCommand } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WebViewCommand(1, "browser", WebViewAction.List).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The loopback ports a web view may never reach, in `desktop.webViewBlockedPorts` and its acknowledgement
 * `desktop.webViewPortsBlocked`: the runtime's own endpoint on Windows and every open tool endpoint.
 */
export declare class WebViewBlockedPorts {
  /**
   * The list's number, which grows with each change, so that an acknowledgement covers every list up to it.
   */
  public readonly serial: number;

  /**
   * The ports, in ascending order.
   */
  public readonly ports: readonly number[];

  /**
   * Creates the list.
   *
   * @param serial A whole number from 0.
   * @param ports Distinct whole numbers from 1 to 65535, in any order.
   * @throws ArgumentException synchronously when the serial or a port is invalid, or a port repeats.
   *
   * @example
   * ```ts
   * import { WebViewBlockedPorts } from "@noldova/desktop.protocol";
   *
   * export const blocked: WebViewBlockedPorts = new WebViewBlockedPorts(3, [52100, 61230]);
   * ```
   */
  public constructor(serial: number, ports: readonly number[]);

  /**
   * Reads a list from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The list.
   * @throws JsonException synchronously when the value is not a valid list.
   *
   * @example
   * ```ts
   * import { WebViewBlockedPorts } from "@noldova/desktop.protocol";
   *
   * export const blocked: WebViewBlockedPorts = WebViewBlockedPorts.fromJson({ serial: 3, ports: [52100] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewBlockedPorts;

  /**
   * Writes the list in its wire form.
   *
   * @returns The list's JSON object.
   *
   * @example
   * ```ts
   * import { WebViewBlockedPorts } from "@noldova/desktop.protocol";
   *
   * export const json = new WebViewBlockedPorts(3, [52100]).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The main process's answer to a `WebViewCommand`, in `desktop.webViewAnswered`: its value, or why it failed.
 */
export declare class WebViewAnswered {
  /**
   * The number of the call it answers.
   */
  public readonly call: number;

  /**
   * The call's value, or `null` when it has none or failed.
   */
  public readonly value: JsonValue;

  /**
   * Why the call failed, or `null`.
   */
  public readonly failure: WebViewFailure | null;

  /**
   * Creates the answer.
   *
   * @param call A positive integer.
   * @param value The value; `null` by default.
   * @param failure The failure, with no value; `null` by default.
   * @throws ArgumentException synchronously when the call is invalid, or the answer carries both a value and a failure.
   *
   * @example
   * ```ts
   * import { WebViewAnswered } from "@noldova/desktop.protocol";
   *
   * export const answered: WebViewAnswered = new WebViewAnswered(1, { kind: "Started" });
   * ```
   */
  public constructor(call: number, value?: JsonValue, failure?: WebViewFailure | null);

  /**
   * Reads an answer from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The answer.
   * @throws JsonException synchronously when the value is not a valid answer.
   *
   * @example
   * ```ts
   * import { WebViewAnswered } from "@noldova/desktop.protocol";
   *
   * export const answered: WebViewAnswered = WebViewAnswered.fromJson({ call: 1, failure: { kind: "ViewClosed" } });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewAnswered;

  /**
   * Writes the answer in its wire form, leaving out a missing value and failure.
   *
   * @returns The answer's JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewAnswered } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new WebViewAnswered(1).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The runtime's call on this machine's secret store, in `desktop.secretCommand`, which only the main process gets and answers
 * with a `SecretAnswered`.
 */
export declare class SecretCommand {
  /**
   * The number that the answer names.
   */
  public readonly call: number;

  /**
   * What the main process does.
   */
  public readonly action: SecretAction;

  /**
   * The value to encrypt, or the ciphertext to decrypt, or `null` to name the device.
   */
  public readonly value: string | null;

  /**
   * Creates the command.
   *
   * @param call A positive integer.
   * @param action What the main process does.
   * @param value A value of 1 to 16,384 characters to encrypt, a ciphertext of 1 to 131,072 characters to decrypt, or `null`,
   * the default, to name the device.
   * @throws ArgumentException synchronously when the call is invalid, or the value doesn't suit the action; the message never
   * holds the value.
   *
   * @example
   * ```ts
   * import { SecretAction, SecretCommand } from "@noldova/desktop.protocol";
   *
   * export const command: SecretCommand = new SecretCommand(1, SecretAction.Device);
   * ```
   */
  public constructor(call: number, action: SecretAction, value?: string | null);

  /**
   * Reads a command from its wire form, which accepts no unknown fields.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The command.
   * @throws JsonException synchronously when the value is not a valid command.
   *
   * @example
   * ```ts
   * import { SecretCommand } from "@noldova/desktop.protocol";
   *
   * export const command: SecretCommand = SecretCommand.fromJson({ call: 1, action: "Device" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): SecretCommand;

  /**
   * Writes the command in its wire form, leaving out a missing value.
   *
   * @returns The command's JSON object.
   *
   * @example
   * ```ts
   * import { SecretAction, SecretCommand } from "@noldova/desktop.protocol";
   *
   * export const json: string = JSON.stringify(new SecretCommand(1, SecretAction.Device).toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The reason a secret call's failure carries: each secret call that fails is `Unavailable`, with a message for the
 * person and, in its `details`, `{ "reason": <SecretFailureReason> }`, which reaches a runtime part, a window part and a
 * command-line part alike.
 */
export declare class SecretFailures {
  /**
   * The `details` of a secret call's failure for a reason.
   *
   * @param reason Why the call failed.
   * @returns `{ "reason": <reason> }`.
   *
   * @example
   * ```ts
   * import { Failure, FailureCode, SecretFailureReason, SecretFailures } from "@noldova/desktop.protocol";
   *
   * export const failure: Failure = new Failure(FailureCode.Unavailable, "Open the app to use its secrets.",
   *   SecretFailures.detailsOf(SecretFailureReason.NotConnected));
   * ```
   */
  public static detailsOf(reason: SecretFailureReason): JsonObject;

  /**
   * Reads why a secret call failed.
   *
   * @param failure The call's failure, such as a `MethodFailureException`'s `failure`.
   * @returns The reason, or `null` for any other failure: one that isn't `Unavailable`, or whose `details` hold no
   * known reason.
   *
   * @example
   * ```ts
   * import { SecretFailureReason, SecretFailures } from "@noldova/desktop.protocol";
   * import { MethodFailureException, type IRuntimePartContext } from "@noldova/desktop.runtime";
   *
   * export async function readTokenAsync(context: IRuntimePartContext): Promise<string | null> {
   *   try {
   *     return await context.secrets.readAsync("notes.syncToken");
   *   }
   *   catch (error) {
   *     if (error instanceof MethodFailureException && SecretFailures.reasonOf(error.failure) === SecretFailureReason.NotConnected)
   *       return null;
   *     throw error;
   *   }
   * }
   * ```
   */
  public static reasonOf(failure: Failure): SecretFailureReason | null;
}

/**
 * The main process's answer to a `SecretCommand`, in `desktop.secretAnswered`: its value, or why it failed.
 */
export declare class SecretAnswered {
  /**
   * The number of the call it answers.
   */
  public readonly call: number;

  /**
   * The device's id, the ciphertext or the secret, or `null` when the call failed.
   */
  public readonly value: string | null;

  /**
   * Why the call failed, or `null`.
   */
  public readonly failure: SecretFailureKind | null;

  /**
   * Creates the answer, which carries exactly one of a value and a failure.
   *
   * @param call A positive integer.
   * @param value The value; `null` by default.
   * @param failure The failure, with no value; `null` by default.
   * @throws ArgumentException synchronously when the call is invalid, or the answer carries both a value and a failure or neither.
   *
   * @example
   * ```ts
   * import { SecretAnswered, SecretFailureKind } from "@noldova/desktop.protocol";
   *
   * export const answered: SecretAnswered = new SecretAnswered(1, null, SecretFailureKind.Unprotected);
   * ```
   */
  public constructor(call: number, value?: string | null, failure?: SecretFailureKind | null);

  /**
   * Reads an answer from its wire form, which accepts no unknown fields.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The answer.
   * @throws JsonException synchronously when the value is not a valid answer.
   *
   * @example
   * ```ts
   * import { SecretAnswered } from "@noldova/desktop.protocol";
   *
   * export const answered: SecretAnswered = SecretAnswered.fromJson({ call: 1, failure: "Unprotected" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): SecretAnswered;

  /**
   * Writes the answer in its wire form, leaving out a missing value and failure.
   *
   * @returns The answer's JSON object.
   *
   * @example
   * ```ts
   * import { SecretAnswered, SecretFailureKind } from "@noldova/desktop.protocol";
   *
   * export const json: string = JSON.stringify(new SecretAnswered(1, null, SecretFailureKind.Unprotected).toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The runtime's call to move one item of a module's folder to the system's trash, in `desktop.trashCommand`, which only the
 * main process gets and answers with a `TrashAnswered`.
 */
export declare class TrashCommand {
  /**
   * The number that the answer names.
   */
  public readonly call: number;

  /**
   * The real path of the item's folder.
   */
  public readonly folder: string;

  /**
   * The item's name in the folder, never a path.
   */
  public readonly name: string;

  /**
   * Creates the command.
   *
   * @param call A positive integer.
   * @param folder The real path of the item's folder.
   * @param name The item's name in the folder.
   * @throws ArgumentException synchronously when the call is invalid, the folder is empty or holds a null character, or the
   * name isn't a single name.
   *
   * @example
   * ```ts
   * import { TrashCommand } from "@noldova/desktop.protocol";
   *
   * export const command: TrashCommand = new TrashCommand(1, "/home/person/.noldova/desktop/modules/notes", "draft.txt");
   * ```
   */
  public constructor(call: number, folder: string, name: string);

  /**
   * Whether a text is the single name of an item in a folder: not empty, not `.` or `..`, with no slash or null character;
   * on Windows also with no backslash or colon, and no dot or space at its end, since Windows reads those as a path or as
   * another name.
   *
   * @param name The text.
   * @param platform The platform, as Node.js names it; `null`, the default, checks only what holds on every platform.
   * @returns Whether it is a single name.
   *
   * @example
   * ```ts
   * import { TrashCommand } from "@noldova/desktop.protocol";
   *
   * export const isName: boolean = TrashCommand.isItemName("../notes", "linux"); // false
   * ```
   */
  public static isItemName(name: string, platform?: string | null): boolean;

  /**
   * Reads a command from its wire form, which accepts no unknown fields.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The command.
   * @throws JsonException synchronously when the value is not a valid command.
   *
   * @example
   * ```ts
   * import { TrashCommand } from "@noldova/desktop.protocol";
   *
   * export const command: TrashCommand = TrashCommand.fromJson({ call: 1, folder: "/data/notes", name: "draft.txt" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): TrashCommand;

  /**
   * Writes the command in its wire form.
   *
   * @returns The command's JSON object.
   *
   * @example
   * ```ts
   * import { TrashCommand } from "@noldova/desktop.protocol";
   *
   * export const json: string = JSON.stringify(new TrashCommand(1, "/data/notes", "draft.txt").toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The main process's answer to a `TrashCommand`, in `desktop.trashAnswered`: the item is in the trash, or why it isn't.
 */
export declare class TrashAnswered {
  /**
   * The number of the call it answers.
   */
  public readonly call: number;

  /**
   * Why the item wasn't moved, or `null` when it was.
   */
  public readonly failure: TrashFailureKind | null;

  /**
   * Creates the answer.
   *
   * @param call A positive integer.
   * @param failure Why the item wasn't moved; `null`, the default, when it was.
   * @throws ArgumentException synchronously when the call is invalid.
   *
   * @example
   * ```ts
   * import { TrashAnswered, TrashFailureKind } from "@noldova/desktop.protocol";
   *
   * export const answered: TrashAnswered = new TrashAnswered(1, TrashFailureKind.Missing);
   * ```
   */
  public constructor(call: number, failure?: TrashFailureKind | null);

  /**
   * Reads an answer from its wire form, which accepts no unknown fields.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The answer.
   * @throws JsonException synchronously when the value is not a valid answer.
   *
   * @example
   * ```ts
   * import { TrashAnswered } from "@noldova/desktop.protocol";
   *
   * export const answered: TrashAnswered = TrashAnswered.fromJson({ call: 1, failure: "Refused" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): TrashAnswered;

  /**
   * Writes the answer in its wire form, leaving out a missing failure.
   *
   * @returns The answer's JSON object.
   *
   * @example
   * ```ts
   * import { TrashAnswered } from "@noldova/desktop.protocol";
   *
   * export const json: string = JSON.stringify(new TrashAnswered(1).toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A module's secret by its name: the payload of `desktop.removeSecret` and `desktop.secretStatus`.
 */
export declare class SecretReference {
  /**
   * The secret's name, `<module>.<name>`, which the module's settings hold in place of the value.
   */
  public readonly name: QualifiedName;

  /**
   * Creates the reference.
   *
   * @param name A module's name, never Noldova Desktop's.
   * @throws ArgumentException synchronously when the name is Noldova Desktop's.
   *
   * @example
   * ```ts
   * import { QualifiedName, SecretReference } from "@noldova/desktop.protocol";
   *
   * export const reference: SecretReference = new SecretReference(QualifiedName.parse("notes.syncToken"));
   * ```
   */
  public constructor(name: QualifiedName);

  /**
   * Reads the reference from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The reference.
   * @throws JsonException synchronously when `name` is missing, isn't a qualified name or is Noldova Desktop's, or a field is
   * unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { SecretReference } from "@noldova/desktop.protocol";
   *
   * export const reference: SecretReference = SecretReference.fromJson({ name: "notes.syncToken" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): SecretReference;

  /**
   * Writes the reference in its wire form.
   *
   * @returns The reference's JSON object.
   *
   * @example
   * ```ts
   * import { QualifiedName, SecretReference } from "@noldova/desktop.protocol";
   *
   * export const json: string = JSON.stringify(new SecretReference(QualifiedName.parse("notes.syncToken")).toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A module's secret and its value: the payload of `desktop.saveSecret`.
 */
export declare class SecretValue {
  /**
   * The secret's name, `<module>.<name>`.
   */
  public readonly name: QualifiedName;

  /**
   * The value, which the main process encrypts before the runtime keeps it.
   */
  public readonly value: string;

  /**
   * Creates the secret.
   *
   * @param name A module's name, never Noldova Desktop's.
   * @param value 1 to 16,384 characters, with no lone surrogate, so the value read back is the value saved.
   * @throws ArgumentException synchronously when the name is Noldova Desktop's, or the value is empty, too long or holds a lone surrogate; the message
   * never holds the value.
   *
   * @example
   * ```ts
   * import { QualifiedName, SecretValue } from "@noldova/desktop.protocol";
   *
   * export function secretOf(token: string): SecretValue {
   *   return new SecretValue(QualifiedName.parse("notes.syncToken"), token);
   * }
   * ```
   */
  public constructor(name: QualifiedName, value: string);

  /**
   * Reads the secret from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The secret.
   * @throws JsonException synchronously when `name` or `value` is missing or invalid, or a field is unknown; its path names the
   * field, never the value.
   *
   * @example
   * ```ts
   * import { SecretValue } from "@noldova/desktop.protocol";
   *
   * export function readSecret(payload: unknown): SecretValue {
   *   return SecretValue.fromJson(payload);
   * }
   * ```
   */
  public static fromJson(value: unknown, path?: string): SecretValue;

  /**
   * Writes the secret in its wire form, value included.
   *
   * @returns The secret's JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { QualifiedName, SecretValue } from "@noldova/desktop.protocol";
   *
   * export function wireOf(token: string): JsonObject {
   *   return new SecretValue(QualifiedName.parse("notes.syncToken"), token).toJson();
   * }
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The web view events the main process passes the runtime in `desktop.webViewEvents`, in the order they happened.
 */
export declare class WebViewEvents {
  /**
   * The events, at least one.
   */
  public readonly events: readonly WebViewEvent[];

  /**
   * Creates the batch.
   *
   * @param events The events, at least one.
   * @throws ArgumentException synchronously when there are none.
   *
   * @example
   * ```ts
   * import { WebViewEvent, WebViewEventKind, WebViewEvents } from "@noldova/desktop.protocol";
   *
   * export const events: WebViewEvents = new WebViewEvents([new WebViewEvent("browser", "1", WebViewEventKind.Closed)]);
   * ```
   */
  public constructor(events: readonly WebViewEvent[]);

  /**
   * Reads a batch from its wire form.
   *
   * @param value The parsed JSON value.
   * @param path The JSON path a rejection reports; `$` by default.
   * @returns The batch.
   * @throws JsonException synchronously when the value is not a valid batch.
   *
   * @example
   * ```ts
   * import { WebViewEvents } from "@noldova/desktop.protocol";
   *
   * export const events: WebViewEvents = WebViewEvents.fromJson({ events: [{ module: "browser", view: "1", kind: "Crashed" }] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): WebViewEvents;

  /**
   * Writes the batch in its wire form.
   *
   * @returns The batch's JSON object.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WebViewEvents } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = WebViewEvents.fromJson({ events: [{ module: "browser", view: "1", kind: "Crashed" }] }).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * One module of the runtime's build: what its declaration says about it and
 * where it stands. An active or off module has no cause; a failed or blocked
 * one has a cause that is safe to show, without a stack or a path outside the
 * data directory, and a blocked one also names the dependency that blocks it.
 * An off module names the switch setting that turns it on.
 */
export declare class ModuleStatus {
  /**
   * The module's id.
   */
  public readonly id: string;

  /**
   * The module's own version, `<major>.<minor>.<patch>`, as it declares it.
   */
  public readonly version: string;

  /**
   * The name people see.
   */
  public readonly displayName: string;

  /**
   * What the module does, in a sentence people see.
   */
  public readonly description: string;

  /**
   * The ids of the modules it depends on, as it declares them.
   */
  public readonly dependencies: readonly string[];

  /**
   * The names it declares, by kind, such as `commands` or `views`.
   */
  public readonly contributions: ReadonlyMap<string, readonly string[]>;

  /**
   * Where the module stands.
   */
  public readonly state: ModuleState;

  /**
   * Why the module is not active; `null` for an active or off module.
   */
  public readonly cause: string | null;

  /**
   * The dependency that is not active, for a blocked module; otherwise
   * `null`.
   */
  public readonly blockedBy: string | null;

  /**
   * The ids of the modules it uses when the app includes them and works
   * without, as it declares them. An optional dependency never blocks it.
   */
  public readonly optionalDependencies: readonly string[];

  /**
   * The name of the `Boolean` setting that turns the module on and off, as
   * its `switchSetting` declares it; `null` for a module that is always on.
   */
  public readonly switchSetting: string | null;

  /**
   * When the checked backup was made that the person can restore the module's damaged database from, as an ISO 8601 date
   * and time; `null` when the module's database isn't the reason it failed or there is nothing to restore.
   */
  public readonly restorableFrom: string | null;

  /**
   * Creates the status.
   *
   * @param id The module's id; not whitespace only.
   * @param version The module's version, `<major>.<minor>.<patch>`: three
   * whole numbers of up to nine digits without leading zeros, such as `0.0.1`.
   * @param displayName The name people see; not whitespace only.
   * @param description What the module does; not whitespace only.
   * @param dependencies The ids of the modules it depends on.
   * @param contributions The names it declares, by kind.
   * @param state Where the module stands.
   * @param cause `null` for an active or off module; otherwise text that is
   * not whitespace only.
   * @param blockedBy For a blocked module, the dependency that blocks it;
   * otherwise `null`, the default.
   * @param optionalDependencies The ids of the modules it uses when the app
   * includes them; none by default.
   * @param switchSetting The setting that turns the module on and off; `null`,
   * the default, for a module that is always on.
   * @param restorableFrom For a failed module, when the backup was made that its database can be restored from; `null`
   * by default.
   * @throws ArgumentException synchronously when the id, the display name or
   * the description is blank, the version does not have that form, an active or off module has a cause, a failed or
   * blocked or unavailable module has none or a blank one, `restorableFrom` is not a date and time or the module has not failed, `blockedBy` is not one of the
   * dependencies of a blocked module, an off module has no switch setting, or
   * the switch setting is blank.
   *
   * @example
   * ```ts
   * import { ModuleState, ModuleStatus } from "@noldova/desktop.protocol";
   *
   * export const status: ModuleStatus = new ModuleStatus(
   *   "notes", "0.0.1", "Notes", "Keeps notes.", ["tasks"], new Map([["commands", ["notes.newNote"]]]), ModuleState.Blocked,
   *   "It depends on tasks, which is not active.", "tasks");
   * ```
   */
  public constructor(
    id: string,
    version: string,
    displayName: string,
    description: string,
    dependencies: readonly string[],
    contributions: ReadonlyMap<string, readonly string[]>,
    state: ModuleState,
    cause: string | null,
    blockedBy?: string | null,
    optionalDependencies?: readonly string[],
    switchSetting?: string | null,
    restorableFrom?: string | null);

  /**
   * Reads the status from its wire form. Unknown fields are ignored.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The status.
   * @throws JsonException synchronously when a field is missing or invalid,
   * or `cause`, `blockedBy`, `switchSetting` or `restorableFrom` does not match
   * the state; its path names the field.
   *
   * @example
   * ```ts
   * import { ModuleStatus } from "@noldova/desktop.protocol";
   *
   * export const status: ModuleStatus = ModuleStatus.fromJson({
   *   id: "notes", version: "0.0.1", displayName: "Notes", description: "Keeps notes.", dependencies: [], contributes: {}, state: "Active"
   * });
   * ```
   */
  public static fromJson(value: unknown, path?: string): ModuleStatus;

  /**
   * Lists the names the module declares of one kind.
   *
   * @param kind The kind, such as `commands`.
   * @returns The names, in declared order; none when it declares none.
   *
   * @example
   * ```ts
   * import type { ModuleStatus } from "@noldova/desktop.protocol";
   *
   * export function listCommands(status: ModuleStatus): readonly string[] {
   *   return status.listContributions("commands");
   * }
   * ```
   */
  public listContributions(kind: string): readonly string[];

  /**
   * Returns the same module in another state, with the same declaration.
   *
   * @param state Where the module stands.
   * @param cause `null` for an active or off module; otherwise text that is
   * not whitespace only.
   * @param blockedBy For a blocked module, the dependency that blocks it;
   * otherwise `null`, the default.
   * @returns The new status.
   * @throws ArgumentException synchronously as the constructor does.
   *
   * @example
   * ```ts
   * import { ModuleState, type ModuleStatus } from "@noldova/desktop.protocol";
   *
   * export function fail(status: ModuleStatus): ModuleStatus {
   *   return status.withState(ModuleState.Failed, "Its window part could not be loaded.");
   * }
   * ```
   */
  public withState(state: ModuleState, cause: string | null, blockedBy?: string | null): ModuleStatus;

  /**
   * Returns the wire form.
   *
   * @returns The `id`, `version`, `displayName`, `description`, `dependencies`,
   * `contributes` and `state` fields, and `cause`, `blockedBy`,
   * `optionalDependencies`, `switchSetting` and `restorableFrom` when there are any.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { ModuleState, ModuleStatus } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new ModuleStatus("notes", "0.0.1", "Notes", "Keeps notes.", [], new Map(), ModuleState.Active, null).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The answer to `desktop.modules`: every module of the build in activation
 * order, with where it stands.
 */
export declare class ModuleStatusList {
  /**
   * The modules' statuses, in activation order.
   */
  public readonly modules: readonly ModuleStatus[];

  /**
   * Creates the list.
   *
   * @param modules The modules' statuses.
   *
   * @example
   * ```ts
   * import { ModuleState, ModuleStatus, ModuleStatusList } from "@noldova/desktop.protocol";
   *
   * export const list: ModuleStatusList = new ModuleStatusList([new ModuleStatus("notes", "0.0.1", "Notes", "Keeps notes.", [], new Map(), ModuleState.Active, null)]);
   * ```
   */
  public constructor(modules: readonly ModuleStatus[]);

  /**
   * Reads the list from its wire form. Unknown fields are ignored.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The list.
   * @throws JsonException synchronously when `modules` is missing or not a
   * list of objects, or a status in it is invalid; its path names the field.
   *
   * @example
   * ```ts
   * import { ModuleStatusList } from "@noldova/desktop.protocol";
   *
   * export const list: ModuleStatusList = ModuleStatusList.fromJson({
   *   modules: [{ id: "notes", version: "0.0.1", displayName: "Notes", description: "Keeps notes.", dependencies: [], contributes: {}, state: "Active" }]
   * });
   * ```
   */
  public static fromJson(value: unknown, path?: string): ModuleStatusList;

  /**
   * Returns the wire form.
   *
   * @returns The `modules` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { ModuleStatusList } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new ModuleStatusList([]).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Where data written by a release that predates the shell was found, as a
 * `PreShellData` failure carries it in its details. Its wire form never
 * changes after protocol version 1.
 */
export declare class PreShellData {
  /**
   * The full path of the data directory that holds the data.
   */
  public readonly location: string;

  /**
   * Creates the details.
   *
   * @param location The data directory's full path; not whitespace only.
   * @throws ArgumentException synchronously when the location is empty or
   * whitespace only.
   *
   * @example
   * ```ts
   * import { PreShellData } from "@noldova/desktop.protocol";
   *
   * export const data: PreShellData = new PreShellData("/home/person/.noldova/desktop");
   * ```
   */
  public constructor(location: string);

  /**
   * Reads the details from their wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The details.
   * @throws JsonException synchronously when `location` is missing, not a
   * string or blank, or another field is present; its path names the field.
   *
   * @example
   * ```ts
   * import { PreShellData } from "@noldova/desktop.protocol";
   *
   * export const data: PreShellData = PreShellData.fromJson({ location: "/home/person/.noldova/desktop" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): PreShellData;

  /**
   * Returns the wire form.
   *
   * @returns The `location` field.
   *
   * @example
   * ```ts
   * import { Failure, FailureCode, PreShellData } from "@noldova/desktop.protocol";
   *
   * export const failure: Failure = new Failure(FailureCode.PreShellData, "This data folder holds data of an older Noldova Desktop Sample.", new PreShellData("/home/person/.noldova/desktop").toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * One of the app's own windows, so a module that acts on the screen can leave it alone.
 */
export declare class AppWindow {
  /**
   * The window's identity on its platform: its window handle (`HWND`) on Windows, its window number on macOS, and its
   * X11 window on Linux; null under Wayland, which gives a window no identity other programs can see.
   */
  public readonly handle: number | null;

  /**
   * The id of the process that owns the window, the app's main process. That process owns every window the app shows,
   * its dialogs, menus and tooltips among them, so any window of this process is the app's.
   */
  public readonly processId: number;

  /**
   * Creates the window.
   *
   * @param handle The window's identity; null or a whole number from 1.
   * @param processId The owning process's id; a whole number from 1.
   * @throws ArgumentException synchronously when a value is invalid.
   *
   * @example
   * ```ts
   * import { AppWindow } from "@noldova/desktop.protocol";
   *
   * export const main: AppWindow = new AppWindow(132_406, 4_210);
   * ```
   */
  public constructor(handle: number | null, processId: number);

  /**
   * Reads the window from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The window.
   * @throws JsonException synchronously when a field is missing, invalid or unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { AppWindow } from "@noldova/desktop.protocol";
   *
   * export const main: AppWindow = AppWindow.fromJson({ handle: null, processId: 4210 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): AppWindow;

  /**
   * Returns the wire form.
   *
   * @returns The `handle` and `processId` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { AppWindow } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new AppWindow(132_406, 4_210).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The app's own windows: the payload of `desktop.appWindowsChanged`.
 */
export declare class AppWindowList {
  /**
   * The windows, in the order they opened.
   */
  public readonly windows: readonly AppWindow[];

  /**
   * Creates the list.
   *
   * @param windows The windows, copied.
   *
   * @example
   * ```ts
   * import { AppWindow, AppWindowList } from "@noldova/desktop.protocol";
   *
   * export const list: AppWindowList = new AppWindowList([new AppWindow(132_406, 4_210)]);
   * ```
   */
  public constructor(windows: readonly AppWindow[]);

  /**
   * Reads the list from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The list.
   * @throws JsonException synchronously when a field is missing, invalid or unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { AppWindowList } from "@noldova/desktop.protocol";
   *
   * export const list: AppWindowList = AppWindowList.fromJson({ windows: [{ handle: 132406, processId: 4210 }] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): AppWindowList;

  /**
   * Returns the wire form.
   *
   * @returns The `windows` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { AppWindowList } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new AppWindowList([]).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The app's main window as the main process last reported it: the payload of `desktop.mainWindowChanged`, and the
 * answer of `desktop.mainWindow`.
 */
export declare class MainWindow {
  /**
   * The window's title, as its title bar and the platform's window list show it.
   */
  public readonly title: string;

  /**
   * Whether the window is shown: false while it is hidden, such as in the tray, or once it is closed.
   */
  public readonly isVisible: boolean;

  /**
   * Whether the window's page has painted: false until it paints, and still false when the window was shown unpainted
   * after waiting too long for its page.
   */
  public readonly isPainted: boolean;

  /**
   * Creates the report.
   *
   * @param title The window's title.
   * @param isVisible Whether the window is shown.
   * @param isPainted Whether the window's page has painted.
   *
   * @example
   * ```ts
   * import { MainWindow } from "@noldova/desktop.protocol";
   *
   * export const main: MainWindow = new MainWindow("Notes", true, true);
   * ```
   */
  public constructor(title: string, isVisible: boolean, isPainted: boolean);

  /**
   * Reads the report from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The report.
   * @throws JsonException synchronously when a field is missing, invalid or unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { MainWindow } from "@noldova/desktop.protocol";
   *
   * export const main: MainWindow = MainWindow.fromJson({ title: "Notes", isVisible: true, isPainted: true });
   * ```
   */
  public static fromJson(value: unknown, path?: string): MainWindow;

  /**
   * Returns the wire form.
   *
   * @returns The `title`, `isVisible` and `isPainted` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { MainWindow } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new MainWindow("Notes", true, true).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * One of the app's shortcuts, so a module that sends keys can refuse it.
 */
export declare class AppShortcut {
  /**
   * The key chord.
   */
  public readonly key: KeyChord;

  /**
   * The command the key runs, or null for a key of the macOS app or window menu, such as Quit, Hide or Minimize.
   */
  public readonly command: string | null;

  /**
   * Whether the shortcut is meant for use while another app is in front too, as the stop key is; the others are for the
   * app's own focused window. It doesn't say that the system has given the app the key.
   */
  public readonly isGlobal: boolean;

  /**
   * Creates the shortcut.
   *
   * @param key The key chord.
   * @param command The command's name, or null; not blank.
   * @param isGlobal Whether the shortcut is meant for use while another app is in front too.
   * @throws ArgumentException synchronously when the command is blank.
   *
   * @example
   * ```ts
   * import { AppShortcut, KeyChord } from "@noldova/desktop.protocol";
   *
   * export const stop: AppShortcut = new AppShortcut(KeyChord.parse("Ctrl+Shift+Period"), "desktop.stopAgentControl", true);
   * ```
   */
  public constructor(key: KeyChord, command: string | null, isGlobal: boolean);

  /**
   * Reads the shortcut from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The shortcut.
   * @throws JsonException synchronously when a field is missing, invalid or unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { AppShortcut } from "@noldova/desktop.protocol";
   *
   * export const quit: AppShortcut = AppShortcut.fromJson({ key: "Mod+Q", command: null, isGlobal: false });
   * ```
   */
  public static fromJson(value: unknown, path?: string): AppShortcut;

  /**
   * Returns the wire form.
   *
   * @returns The `key`, `command` and `isGlobal` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { AppShortcut, KeyChord } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new AppShortcut(KeyChord.parse("Mod+B"), "desktop.toggleLeftDock", false).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The app's shortcuts: the payload of `desktop.appShortcutsChanged`.
 */
export declare class AppShortcutList {
  /**
   * The shortcuts.
   */
  public readonly shortcuts: readonly AppShortcut[];

  /**
   * Creates the list.
   *
   * @param shortcuts The shortcuts, copied.
   *
   * @example
   * ```ts
   * import { AppShortcut, AppShortcutList, KeyChord } from "@noldova/desktop.protocol";
   *
   * export const list: AppShortcutList = new AppShortcutList([new AppShortcut(KeyChord.parse("Mod+Q"), null, false)]);
   * ```
   */
  public constructor(shortcuts: readonly AppShortcut[]);

  /**
   * Reads the list from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The list.
   * @throws JsonException synchronously when a field is missing, invalid or unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { AppShortcutList } from "@noldova/desktop.protocol";
   *
   * export const list: AppShortcutList = AppShortcutList.fromJson({ shortcuts: [{ key: "Mod+Q", command: null, isGlobal: false }] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): AppShortcutList;

  /**
   * Returns the wire form.
   *
   * @returns The `shortcuts` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { AppShortcutList } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new AppShortcutList([]).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.agentControlChanged` and the answer of
 * `desktop.agentControl`: whether the person or a runtime part stopped agent
 * control, and whether any agent session is open.
 */
export declare class AgentControlState {
  /**
   * Whether agent control is stopped: every call fails with `Stopped` until
   * the person resumes it.
   */
  public readonly isStopped: boolean;

  /**
   * Whether any agent session is open, from `openSession` until its `end`.
   */
  public readonly isActing: boolean;

  /**
   * Creates the payload.
   *
   * @param isStopped Whether agent control is stopped.
   * @param isActing Whether any agent session is open.
   *
   * @example
   * ```ts
   * import { AgentControlState } from "@noldova/desktop.protocol";
   *
   * export const stopped: AgentControlState = new AgentControlState(true, true);
   * ```
   */
  public constructor(isStopped: boolean, isActing: boolean);

  /**
   * Reads a payload from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The payload.
   * @throws JsonException synchronously when `isStopped` or `isActing` is
   * missing or not a boolean, or another field is present; its path names the
   * field.
   *
   * @example
   * ```ts
   * import { AgentControlState } from "@noldova/desktop.protocol";
   *
   * export const state: AgentControlState = AgentControlState.fromJson({ isStopped: false, isActing: true });
   * ```
   */
  public static fromJson(value: unknown, path?: string): AgentControlState;

  /**
   * Returns the wire form.
   *
   * @returns The `isStopped` and `isActing` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { AgentControlState } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new AgentControlState(false, false).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Noldova Desktop's own default keys, which a module's web view never declares.
 */
export declare class ShellKeys {
  /**
   * The stop key's default, `Ctrl+Shift+Period`, for `desktop.stopAgentControl`.
   */
  public static readonly stopAgentControl: KeyChord;

  /**
   * Noldova Desktop's default keys on a platform, each with its command's name.
   *
   * @param platform The platform, as Node.js names it, such as `darwin`.
   * @returns Each key and its command, a command with more than one key once
   * for each.
   *
   * @example
   * ```ts
   * import { type KeyChord, ShellKeys } from "@noldova/desktop.protocol";
   *
   * export const keys: readonly (readonly [KeyChord, string])[] = ShellKeys.list("darwin");
   * ```
   */
  public static list(platform: string): readonly (readonly [KeyChord, string])[];

  /**
   * Noldova Desktop's default keys on a platform that a focused web view's page
   * keeps, each with its command's name: the page gets the key while it has
   * the focus, a pane may declare it, and the shell takes it everywhere else.
   *
   * @param platform The platform, as Node.js names it, such as `darwin`.
   * @returns Each key and its command, a command with more than one key once
   * for each.
   *
   * @example
   * ```ts
   * import { type KeyChord, ShellKeys } from "@noldova/desktop.protocol";
   *
   * export const keys: readonly (readonly [KeyChord, string])[] = ShellKeys.pageFirst("win32");
   * ```
   */
  public static pageFirst(platform: string): readonly (readonly [KeyChord, string])[];

  /**
   * Noldova Desktop's default keys on a platform that a pane may declare,
   * each with its command's name: F6 and Shift+F6 move the focus through the
   * window's regions, but a pane that declares one takes it while one of its
   * views has the focus; `Mod+F6` and `Mod+Shift+F6`, in `list`, always do.
   *
   * @param platform The platform, as Node.js names it, such as `darwin`.
   * @returns Each key and its command.
   *
   * @example
   * ```ts
   * import { type KeyChord, ShellKeys } from "@noldova/desktop.protocol";
   *
   * export const keys: readonly (readonly [KeyChord, string])[] = ShellKeys.declarable("linux");
   * ```
   */
  public static declarable(platform: string): readonly (readonly [KeyChord, string])[];

  /**
   * Whether a key is one of Noldova Desktop's default keys, or the stop key's
   * default, on a platform.
   *
   * @param key The key.
   * @param platform The platform, as Node.js names it, such as `win32`.
   * @returns True when the key means one of them there.
   *
   * @example
   * ```ts
   * import { KeyChord, ShellKeys } from "@noldova/desktop.protocol";
   *
   * export const isTaken: boolean = ShellKeys.has(KeyChord.parse("Mod+W"), "win32");
   * ```
   */
  public static has(key: KeyChord, platform: string): boolean;
}

/**
 * The names of the events the shell publishes.
 */
export declare class ShellEvents {
  /**
   * `desktop.notifications`: the runtime's notifications or a device's Do not disturb changed; its payload is a
   * `NotificationBroadcast`.
   */
  public static readonly notifications: QualifiedName;

  /**
   * `desktop.settingsChanged`: a setting's value was set or reset; its payload
   * is a `SettingChange` with the value now in effect for its key.
   */
  public static readonly settingsChanged: QualifiedName;

  /**
   * `desktop.work`: work began or ended in the runtime; its payload is a
   * `WorkReport` of all the work now in progress.
   */
  public static readonly work: QualifiedName;

  /**
   * `desktop.awake`: a module's ask to keep the computer awake began or
   * ended; its payload is a `WorkReport` whose descriptions are the reasons
   * of the asks now open.
   */
  public static readonly awake: QualifiedName;

  /**
   * `desktop.launcherEntries`: a module replaced its launcher entries, or
   * went; its payload is a `LauncherReport` of every module's entries.
   */
  public static readonly launcherEntries: QualifiedName;

  /**
   * `desktop.updating`: the runtime is preparing for an update. Every client
   * answers with `desktop.updateSaved`: a main process once its windows have saved,
   * the command line at once. Its payload is an `UpdateAnnouncement`.
   */
  public static readonly updating: QualifiedName;

  /**
   * `desktop.updateEnded`: the update the runtime prepared for stopped before
   * the runtime did, so the runtime works as before. It has no payload.
   */
  public static readonly updateEnded: QualifiedName;

  /**
   * `desktop.quitting`: a client asked the runtime with `desktop.quit` to quit
   * its main processes. A main process quits as its Quit Noldova Desktop Sample does: its windows
   * save, and it asks the person when work is in progress. A main process that
   * stays open answers with `desktop.quitAnswered`; one that quits asks the
   * runtime to stop with `desktop.stop` and ends its connection. It has no
   * payload.
   */
  public static readonly quitting: QualifiedName;

  /**
   * `desktop.commandsChanged`: a runtime command was registered or withdrawn,
   * or its enabled or checked state changed; its payload is the whole
   * `CommandList`, with a sequence greater than any list before it.
   */
  public static readonly commandsChanged: QualifiedName;

  /**
   * `desktop.modulesChanged`: a module turned off or on while the runtime
   * runs, with the modules that depend on it; its payload is the whole
   * `ModuleStatusList`, as `desktop.modules` answers it.
   */
  public static readonly modulesChanged: QualifiedName;

  /**
   * `desktop.programsChanged`: a program a module runs started or exited, or
   * the process group an exited program left ended; its payload is the whole
   * `ProgramStatusList`, with a sequence greater than any list before it.
   */
  public static readonly programsChanged: QualifiedName;

  /**
   * `desktop.recentCommandsChanged`: a device ran a command from command search; its payload is that device's
   * `RecentCommands`.
   */
  public static readonly recentCommandsChanged: QualifiedName;

  /**
   * `desktop.webViewCommand`: a runtime part calls on its module's web views; the runtime sends it to one main process only,
   * and its payload is a `WebViewCommand`, which the main process answers with `desktop.webViewAnswered`.
   */
  public static readonly webViewCommand: QualifiedName;

  /**
   * `desktop.secretCommand`: the runtime asks the main process for this machine's device, or to encrypt or decrypt a secret
   * with this machine's store; the runtime sends it to one main process only, and its payload is a `SecretCommand`, which the
   * main process answers with `desktop.secretAnswered`.
   */
  public static readonly secretCommand: QualifiedName;

  /**
   * `desktop.trashCommand`: the runtime asks the main process to move one item of a module's folder to the system's trash; the
   * runtime sends it to one main process only, and its payload is a `TrashCommand`, which the main process answers with
   * `desktop.trashAnswered`.
   */
  public static readonly trashCommand: QualifiedName;

  /**
   * `desktop.agentControlChanged`: agent control stopped or resumed, or the first agent session opened or the last one ended;
   * its payload is an `AgentControlState`.
   */
  public static readonly agentControlChanged: QualifiedName;

  /**
   * `desktop.webViewBlockedPorts`: the loopback ports the runtime and its modules' tool endpoints listen on, which a web view may
   * never reach; the runtime sends it to one main process only, on each change while it is connected, and its payload is a
   * `WebViewBlockedPorts`, which the main process acknowledges with `desktop.webViewPortsBlocked` once it refuses them.
   */
  public static readonly webViewBlockedPorts: QualifiedName;

  /**
   * `desktop.microphoneReceiverLost`: the runtime part that heard the app's microphone no longer receives it; the runtime
   * sends it to the main process that started the microphone only, and its payload is a `MicrophoneReceiverLost`.
   */
  public static readonly microphoneReceiverLost: QualifiedName;
}

/**
 * The client names the shell's own clients give in their handshake.
 */
export declare class ShellClients {
  /**
   * `mainProcess`: the main process, which `desktop.quit` asks to quit.
   */
  public static readonly mainProcess: string;

  /**
   * `cli`: the command line.
   *
   * @example
   * ```ts
   * import { ShellClients } from "@noldova/desktop.protocol";
   *
   * export const isCommandLine: boolean = ShellClients.commandLine === "cli";
   * ```
   */
  public static readonly commandLine: string;
}

/**
 * The notification kinds the shell posts itself. They belong to no module,
 * so turning modules' notifications off never mutes them, and they run only
 * the shell's own commands.
 */
export declare class ShellNotifications {
  /**
   * `desktop.saveFailed`: a window part's save failed before its module was
   * turned off or stopped, or before the layout was reset; an error naming the
   * module. While Noldova Desktop Sample closes, the person is asked instead.
   */
  public static readonly saveFailed: QualifiedName;

  /**
   * `desktop.saveUnfinished`: a window part did not finish saving within its
   * time while Noldova Desktop Sample was closing, and Noldova Desktop Sample closed without it; a
   * warning naming the module.
   */
  public static readonly saveUnfinished: QualifiedName;

  /**
   * `desktop.updateReady`: a newer version of Noldova Desktop Sample is downloaded and ready
   * to install, keyed by the version; it opens Settings' About page and
   * offers to restart to install it.
   */
  public static readonly updateReady: QualifiedName;

  /**
   * `desktop.support`: Help's Open log folder or Copy details, keyed by the
   * command's name; a lasting warning when it did not happen, offering to try
   * again, and a passing success when the details were copied.
   */
  public static readonly support: QualifiedName;

  /**
   * `desktop.databaseDamaged`: the check of a cloned backup found its
   * database damaged, keyed by the database's owner; an error that names the
   * last backup that passed its check. Each start posts it again until the
   * person has read, dismissed or cleared it.
   * It is also posted the first time a module's database shows damage while
   * the runtime runs, once until the runtime starts again.
   */
  public static readonly databaseDamaged: QualifiedName;

  /**
   * `desktop.databaseNotRestored`: a restore a person asked for failed and left the module's database as it was, keyed
   * by the module; an error that says why.
   */
  public static readonly databaseNotRestored: QualifiedName;

  /**
   * `desktop.permissionNotSaved`: a revoked permission or a "deny always"
   * could not be saved; one error that names all of them and goes away once
   * every one is saved, as a restart could bring back the permission until then.
   */
  public static readonly permissionNotSaved: QualifiedName;

  /**
   * `desktop.settingNotSaved`: a changed or reset setting could not be saved,
   * so it is back to its last saved value; one error that names every such
   * setting and goes away once a later change of each is saved.
   */
  public static readonly settingNotSaved: QualifiedName;

  /**
   * The terminals kept by another installation cannot be reached from this one.
   */
  public static readonly otherTerminals: QualifiedName;

  /**
   * `desktop.olderTerminals`: terminals that another version of the app
   * started may still run. This version can't show them; one warning that goes
   * away once they have ended.
   */
  public static readonly olderTerminals: QualifiedName;

  /**
   * `desktop.terminalsUnavailable`: no lasting terminal can be opened; one
   * warning that says what to do and goes away once one can.
   */
  public static readonly terminalsUnavailable: QualifiedName;

  /**
   * Every kind above, in this order.
   *
   * @example
   * ```ts
   * import { ShellNotifications } from "@noldova/desktop.protocol";
   *
   * export const isShellKind: boolean = ShellNotifications.all.some(t => t.text === "desktop.saveFailed");
   * ```
   */
  public static readonly all: readonly QualifiedName[];
}

/**
 * The names of the shell's methods that every build understands. They never
 * change after protocol version 1.
 */
export declare class ShellMethods {
  /**
   * `desktop.stop`: asks the runtime to stop; its payload is a `StopRequest`.
   */
  public static readonly stop: QualifiedName;

  /**
   * `desktop.moveAside`: asks the runtime to move data that predates the
   * shell aside, after a `PreShellData` failure.
   */
  public static readonly moveAside: QualifiedName;

  /**
   * `desktop.modules`: asks the runtime for every module of its build, what
   * its declaration says and where it stands; it answers with a
   * `ModuleStatusList`. A client that never asks
   * is unaffected.
   */
  public static readonly modules: QualifiedName;

  /**
   * `desktop.switchesHandled`: waits until the runtime has handled every
   * change of a module's switch made so far, with each module it started or
   * stopped, and answers `null`. The `desktop.modulesChanged` events of these
   * changes come before the answer.
   */
  public static readonly switchesHandled: QualifiedName;

  /**
   * `desktop.work`: asks the runtime what work is in progress, without
   * stopping anything; it answers with a `WorkReport`.
   */
  public static readonly work: QualifiedName;

  /**
   * `desktop.awake`: asks the runtime which modules want the computer kept
   * awake; it answers with a `WorkReport` of the open asks' reasons.
   */
  public static readonly awake: QualifiedName;

  /**
   * `desktop.launcherEntries`: asks the runtime for the modules' launcher
   * entries; it answers with a `LauncherReport`.
   */
  public static readonly launcherEntries: QualifiedName;

  /**
   * `desktop.programs`: asks the runtime for the programs its modules run; it
   * answers with a `ProgramStatusList`.
   */
  public static readonly programs: QualifiedName;

  /**
   * `desktop.update`: asks a runtime of the same build to prepare for an
   * update; its payload is an `UpdateRequest`. The runtime announces
   * `desktop.updating`, waits for every other client's `desktop.updateSaved` and
   * answers with an `UpdateReady`.
   */
  public static readonly update: QualifiedName;

  /**
   * `desktop.updateSaved`: a client's answer to `desktop.updating`; its payload
   * is an `UpdateSaved`. An answer that names an earlier update is refused with
   * `Conflict` and counts for none.
   */
  public static readonly updateSaved: QualifiedName;

  /**
   * `desktop.quit`: asks the runtime to quit the main processes connected to it, as
   * their Quit Noldova Desktop Sample does. The runtime announces `desktop.quitting`, or
   * answers at once with `NoMainProcess` when no main process is connected. A main process
   * quits once the runtime accepts its `desktop.stop`; the call then answers
   * with a `QuitReport` once every asked main process's connection has ended or
   * the runtime begins to stop. A main process that stays open fails the call:
   * with `Cancelled` when the person kept Noldova Desktop Sample open, with `Conflict` when
   * a save failed. A main process whose connection ends, or a runtime that
   * stops, before any main process quit fails it with `Unavailable`. A call made
   * while another waits joins it. While the call waits, its client is not
   * counted as sharing the runtime when a main process asks it to stop. It takes
   * no payload.
   */
  public static readonly quit: QualifiedName;

  /**
   * `desktop.quitAnswered`: a main process's answer to `desktop.quitting` when it
   * stayed open; its payload is a `QuitAnswered`.
   */
  public static readonly quitAnswered: QualifiedName;

  /**
   * `desktop.commands`: asks the runtime for the commands its active modules'
   * runtime parts registered; it answers with a `CommandList`.
   */
  public static readonly commands: QualifiedName;

  /**
   * `desktop.runCommand`: runs a runtime command; its payload is a
   * `CommandRun` and its answer whatever the command returns. A command that
   * is not registered fails with `NotFound`.
   */
  public static readonly runCommand: QualifiedName;

  /**
   * `desktop.notifications`: asks the runtime for its notifications; its payload is a `NotificationsQuery` and its answer a
   * `NotificationState` for that device.
   */
  public static readonly notifications: QualifiedName;

  /**
   * `desktop.postNotification`: posts a notification for a window part; its payload is a `NotificationPost` whose kind its
   * module declares, and its answer the `NotificationReference` of the notification it created or replaced.
   */
  public static readonly postNotification: QualifiedName;

  /**
   * `desktop.dismissNotification`: removes a notification; its payload is a `NotificationReference`. One that is already gone,
   * or whose sequence a later post replaced, is ignored.
   */
  public static readonly dismissNotification: QualifiedName;

  /**
   * `desktop.markNotificationsRead`: marks every notification read, as opening the notifications list does; it takes no payload.
   */
  public static readonly markNotificationsRead: QualifiedName;

  /**
   * `desktop.clearNotifications`: removes every notification that reports no work in progress, as the list's Clear all does;
   * it takes no payload.
   */
  public static readonly clearNotifications: QualifiedName;

  /**
   * `desktop.readWindowBounds`: reads the bounds the main process kept for a
   * window; its payload is a `WindowStateKey` and its answer a
   * `WindowStateValue`.
   */
  public static readonly readWindowBounds: QualifiedName;

  /**
   * `desktop.writeWindowBounds`: keeps a window's bounds; its payload is a
   * `WindowStateWrite`.
   */
  public static readonly writeWindowBounds: QualifiedName;

  /**
   * `desktop.readWindowLayout`: reads the layout a window kept; its payload is
   * a `WindowStateKey` and its answer a `WindowStateValue`.
   */
  public static readonly readWindowLayout: QualifiedName;

  /**
   * `desktop.writeWindowLayout`: keeps a window's layout; its payload is a
   * `WindowStateWrite`.
   */
  public static readonly writeWindowLayout: QualifiedName;

  /**
   * `desktop.writeWindowLayouts`: keeps the layouts of several windows
   * together, all of them or none; its payload is a `WindowStateWrites`. It is
   * answered only once they are saved, and fails when they could not be.
   */
  public static readonly writeWindowLayouts: QualifiedName;

  /**
   * `desktop.forgetWindowState`: forgets the bounds and layout kept for a
   * window that closed on its own; its payload is a `WindowStateKey`.
   */
  public static readonly forgetWindowState: QualifiedName;

  /**
   * `desktop.settings`: asks for every setting's definition and its value for
   * the application; its payload is a `SettingsQuery` and its answer a
   * `SettingsSnapshot`.
   */
  public static readonly settings: QualifiedName;

  /**
   * `desktop.readSetting`: asks for a setting's value in effect for a key,
   * resolved through the key's scope object, its enclosing scope objects,
   * the application and the default; its payload is a `SettingKey` and its
   * answer a `SettingEntry`. It fails as `desktop.setSetting` does.
   */
  public static readonly readSetting: QualifiedName;

  /**
   * `desktop.setSetting`: sets a setting's value; its payload is a
   * `SettingValue`. An unknown setting fails with `NotFound`; a value the
   * setting does not accept, a scope it does not list, or a device setting
   * without a device fails with `InvalidParams`.
   */
  public static readonly setSetting: QualifiedName;

  /**
   * `desktop.resetSetting`: returns a setting to the value of its enclosing
   * scopes or its default; its payload is a `SettingKey`. It fails as
   * `desktop.setSetting` does.
   */
  public static readonly resetSetting: QualifiedName;

  /**
   * `desktop.recentCommands`: asks for the commands a device ran recently from command search; its payload is a
   * `RecentCommandsQuery` and its answer that device's `RecentCommands`, without the device.
   */
  public static readonly recentCommands: QualifiedName;

  /**
   * `desktop.recordCommand`: records that a device ran a command from command search; its payload is a `RecentCommandUse`.
   * The runtime keeps each device's 20 newest and publishes `desktop.recentCommandsChanged`.
   */
  public static readonly recordCommand: QualifiedName;

  /**
   * `desktop.microphone`: the main process tells the runtime that the app's own microphone started, heard sound or ended;
   * its payload is a `MicrophoneEvent` and its answer whether the part the app names took it. The runtime refuses it
   * from any other client, and ends the sound itself when the main process's connection closes.
   */
  public static readonly microphone: QualifiedName;

  /**
   * `desktop.windowClosed`: the main process tells the runtime that one of its windows closed for good; its payload is a
   * `WindowClosed`. A reload, including one after a page crash, keeps the window and sends nothing. The runtime reports
   * the window's closure to every active part after the requests the window sent before it, refuses later requests
   * from it, and sends it no more events.
   */
  public static readonly windowClosed: QualifiedName;

  /**
   * `desktop.windowKeys`: the main process tells the runtime the key of every window it will bring back, open or kept
   * for a restart, each time it connects; its payload is a `WindowKeyList`. The runtime adds the key of each window
   * whose requests it has heard from that main process, and gives the set to each part's `onWindowKeys`.
   */
  public static readonly windowKeys: QualifiedName;

  /**
   * `desktop.grantFile`: the main process grants a module's runtime part one file the person picked, dropped or
   * pasted in a window; its payload is a `FileGrant`. The runtime takes it only from the app's main process, and
   * refuses it once the window has as many live grants as it allows.
   */
  public static readonly grantFile: QualifiedName;

  /**
   * `desktop.discardFileGrants`: a window part ends grants it no longer needs; its payload is a `FileGrantsDiscard`.
   * The runtime ends only the grants of the request's window and page, and passes over any other.
   */
  public static readonly discardFileGrants: QualifiedName;

  /**
   * `desktop.endFileGrants`: the main process tells the runtime that a window's page ended, by a reload or a crash;
   * its payload is a `FileGrantsEnded`. The runtime ends every grant of that page.
   */
  public static readonly endFileGrants: QualifiedName;

  /**
   * `desktop.resolveFileShare`: the main process asks which file a runtime part shared with a window, for a request
   * on its own scheme; its payload is a `FileShareResolve` and its answer the share's `FileGrant`. The runtime takes
   * it only from the app's main process, answers only a live share of that connection, and answers `NotFound`
   * otherwise.
   */
  public static readonly resolveFileShare: QualifiedName;

  /**
   * `desktop.webViewAnswered`: the main process answers a `desktop.webViewCommand`; its payload is a `WebViewAnswered`.
   * The runtime takes an answer only from the main process it sent the command to.
   */
  public static readonly webViewAnswered: QualifiedName;

  /**
   * `desktop.webViewFilterRequests`: the main process asks the filters of the modules that own web views about requests of their
   * pages; its payload is a list of `WebViewRequest` and its answer a list as long, with each request's own `WebViewVerdict`, or
   * the `WebViewCutAddress` it goes to instead: `Allow` for one the runtime can't read or whose view or filter it doesn't know. A number in a verdict's place names one the
   * filter hasn't given yet, so a slow one holds up no other; `desktop.webViewFilterAnswer` waits for it.
   */
  public static readonly webViewFilterRequests: QualifiedName;

  /**
   * `desktop.webViewFilterAnswer`: the main process waits for a verdict that `desktop.webViewFilterRequests` answered with a
   * number; its payload is that number and its answer the `WebViewVerdict` or `WebViewCutAddress`, `Allow` for a number the runtime
   * doesn't hold.
   */
  public static readonly webViewFilterAnswer: QualifiedName;

  /**
   * `desktop.webViewInjectRequest`: the main process asks the filter of the module that owns a web view what to put in a page the
   * view is about to load; its payload is a `WebViewDocument` and its answer a `WebViewInjection`, or `null` for none.
   */
  public static readonly webViewInjectRequest: QualifiedName;

  /**
   * `desktop.webViewEvents`: the main process passes the runtime its web views' events, in order; its payload is a
   * `WebViewEvents`, and the runtime gives each event only to the module that owns its view.
   */
  public static readonly webViewEvents: QualifiedName;

  /**
   * `desktop.readWebViewBlockedPorts`: the main process reads the loopback ports its web views may never reach, each time it
   * connects, before it acknowledges them with `desktop.webViewPortsBlocked`; it takes no payload, and it answers a
   * `WebViewBlockedPorts` to the one main process the runtime sends its web view calls to, and `null` to any other client.
   */
  public static readonly readWebViewBlockedPorts: QualifiedName;

  /**
   * `desktop.webViewPortsBlocked`: the main process acknowledges a `WebViewBlockedPorts` it read or was sent once its web views refuse
   * those ports; its payload is the `WebViewBlockedPorts` it applied, and the runtime gives a tool endpoint's address to its
   * module only after the acknowledgement that covers its port.
   */
  public static readonly webViewPortsBlocked: QualifiedName;

  /**
   * `desktop.saveSecret`: saves or replaces a module's secret on this machine; its payload is a `SecretValue`, and it answers
   * `null`. The main process encrypts the value with this machine's store, and the runtime keeps only what it encrypted; it fails
   * with `Unavailable` and a reason a module can show when this machine has no store that protects the value, or the app's main
   * process isn't connected.
   */
  public static readonly saveSecret: QualifiedName;

  /**
   * `desktop.removeSecret`: removes a module's secret from this machine; its payload is a `SecretReference`, and it answers
   * `null`, whether or not the secret was set.
   */
  public static readonly removeSecret: QualifiedName;

  /**
   * `desktop.restoreDatabase`: restores a module's damaged database from a checked backup; its payload is a
   * `RestoreDatabaseRequest`. Only the app's windows may ask. The runtime answers `null` and stops, and its next start
   * restores before it opens the database. It answers `Conflict` with the running work when the policy is `IfIdle` and
   * something runs, and `NotFound` when the module or that backup can't be restored any more.
   */
  public static readonly restoreDatabase: QualifiedName;

  /**
   * `desktop.secretStatus`: says whether a module's secret is set on this machine; its payload is a `SecretReference`, and it
   * answers `true` or `false`, never the value.
   */
  public static readonly secretStatus: QualifiedName;

  /**
   * `desktop.secretAnswered`: the main process answers a `desktop.secretCommand`; its payload is a `SecretAnswered`.
   * The runtime takes an answer only from the main process it sent the command to.
   */
  public static readonly secretAnswered: QualifiedName;

  /**
   * `desktop.trashAnswered`: the main process answers a `desktop.trashCommand`; its payload is a `TrashAnswered`.
   * The runtime takes an answer only from the main process it sent the command to.
   */
  public static readonly trashAnswered: QualifiedName;

  /**
   * `desktop.agentControl`: reads whether agent control is stopped and whether any agent session is open; it takes no
   * payload and answers with an `AgentControlState`.
   */
  public static readonly agentControl: QualifiedName;

  /**
   * `desktop.appWindowsChanged`: the main process gives the runtime the whole list of the app's own windows, as it connects
   * and whenever a window opens or closes; its payload is an `AppWindowList`. The runtime takes it only from the main
   * process, and empties the list when that main process's connection closes.
   */
  public static readonly appWindowsChanged: QualifiedName;

  /**
   * `desktop.appShortcutsChanged`: the main process gives the runtime the whole list of the app's shortcuts, as it
   * connects and whenever one changes; its payload is an `AppShortcutList`. The runtime takes it only from the main
   * process, and empties the list when that main process's connection closes.
   */
  public static readonly appShortcutsChanged: QualifiedName;

  /**
   * `desktop.mainWindowChanged`: the main process gives the runtime its main window's title and whether it is shown, as
   * it connects and whenever either changes; its payload is a `MainWindow`. The runtime takes it only from the main
   * process, and forgets it when that main process's connection closes.
   */
  public static readonly mainWindowChanged: QualifiedName;

  /**
   * `desktop.mainWindow`: reads the main window as the main process last reported it; it takes no payload and answers
   * with a `MainWindow`, or null before the main process reports one.
   */
  public static readonly mainWindow: QualifiedName;
}

/**
 * A key as a keyboard event reports it: what `KeyChord.matches` compares.
 * A DOM `KeyboardEvent` satisfies it.
 */
export interface IKeyStroke {
  /**
   * The key's value, such as `k`, `K`, `Enter` or `~`.
   */
  readonly key: string;

  /**
   * The physical key, such as `KeyK` or `Backquote`.
   */
  readonly code: string;

  /**
   * Whether Control is held.
   */
  readonly ctrlKey: boolean;

  /**
   * Whether Alt, or Option on macOS, is held.
   */
  readonly altKey: boolean;

  /**
   * Whether Shift is held.
   */
  readonly shiftKey: boolean;

  /**
   * Whether Cmd on macOS, or the Windows or Super key, is held.
   */
  readonly metaKey: boolean;
}

/**
 * What another setting must be for a setting to show: an option of a choice,
 * such as a field for an address that shows only while "A page I choose" is
 * chosen, or a switch that is on, or off.
 */
export declare class SettingMatch {
  /**
   * The other setting's name: a choice with options or a switch, of the same
   * module, that has no `shownWhile` itself.
   */
  public readonly setting: QualifiedName;

  /**
   * The value it must have: one of a choice's options, or whether a switch
   * is on.
   */
  public readonly value: string | boolean;

  /**
   * Creates the match.
   *
   * @param setting The other setting's name.
   * @param value The value it must have, an option or whether a switch is
   * on.
   *
   * @example
   * ```ts
   * import { QualifiedName, SettingMatch } from "@noldova/desktop.protocol";
   *
   * export const match: SettingMatch = new SettingMatch(QualifiedName.parse("notes.start"), "Chosen");
   * ```
   */
  public constructor(setting: QualifiedName, value: string | boolean);

  /**
   * Reads a match from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The match.
   * @throws JsonException synchronously when a field is missing or invalid
   * or another field is present.
   *
   * @example
   * ```ts
   * import { SettingMatch } from "@noldova/desktop.protocol";
   *
   * export const match: SettingMatch = SettingMatch.fromJson({ setting: "notes.start", value: "Chosen" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): SettingMatch;

  /**
   * Returns the wire form.
   *
   * @returns The `setting` and `value` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { QualifiedName, SettingMatch } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new SettingMatch(QualifiedName.parse("notes.start"), "Chosen").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * One option of a choice setting: the value stored and the title people
 * see.
 */
export declare class SettingOption {
  /**
   * The value a setting holds when this option is chosen.
   */
  public readonly value: string;

  /**
   * The title people see.
   */
  public readonly title: string;

  /**
   * What the app must have for the option to show in Settings; `null` for
   * an option that shows in every app.
   */
  public readonly shownWith: SettingCondition | null;

  /**
   * Whether the running app hides the option, since it lacks what
   * {@link SettingOption.shownWith} asks for. The setting still accepts the
   * value. The runtime part decides it; a module's `settings.json` can't.
   */
  public readonly isHidden: boolean;

  /**
   * Creates the option.
   *
   * @param value The stored value; empty, such as for a "Provider default"
   * option, or not blank.
   * @param title The title people see; not blank, and it may name keys by
   * `{key:<chord>}` tokens, as `KeyText` reads them.
   * @param shownWith What the app must have for the option to show; `null`
   * by default.
   * @param isHidden Whether the running app hides the option; `false` by
   * default.
   * @throws ArgumentException synchronously when the value is only white
   * space or the title is blank.
   *
   * @example
   * ```ts
   * import { SettingOption } from "@noldova/desktop.protocol";
   *
   * export const option: SettingOption = new SettingOption("Dark", "Dark");
   * ```
   */
  public constructor(value: string, title: string, shownWith?: SettingCondition | null, isHidden?: boolean);

  /**
   * Reads an option from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The option.
   * @throws JsonException synchronously when a field is missing or not a
   * string, the value is only white space, the title is blank, `shownWith`
   * is no condition, `hidden` is no boolean, or another field is present.
   *
   * @example
   * ```ts
   * import { SettingOption } from "@noldova/desktop.protocol";
   *
   * export const option: SettingOption = SettingOption.fromJson({ value: "Dark", title: "Dark" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): SettingOption;

  /**
   * Returns the wire form.
   *
   * @returns The `value` and `title` fields, `shownWith` when the option has
   * it, and `hidden` when the app hides the option.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { SettingOption } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new SettingOption("Dark", "Dark").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The type of a setting's value: its kind and the limits of that kind. It
 * decides which values a setting accepts.
 */
export declare class SettingType {
  /**
   * The kind of value.
   */
  public readonly kind: SettingKind;

  /**
   * A fixed choice's options; empty for a dynamic choice and the other kinds.
   */
  public readonly options: readonly SettingOption[];

  /**
   * Whether a choice is dynamic: its module's window part supplies its
   * options at run time, so it accepts any string; `false` for a fixed
   * choice and the other kinds.
   */
  public readonly isDynamic: boolean;

  /**
   * Whether a text is checked: its module's window part supplies a check,
   * through `IWindowPartContext.provideSettingCheck`, and Settings refuses
   * a value the check answers with a message; `false` for an unchecked
   * text and the other kinds.
   */
  public readonly isChecked: boolean;

  /**
   * Whether Settings draws a number as a slider from its minimum to its
   * maximum, moving by its step; `false` for a number Settings draws as a
   * typed field, the default, and for the other kinds. A module asks for
   * the slider with `"display": "slider"` in the number's type.
   */
  public readonly isSlider: boolean;

  /**
   * Whether a number may be unlimited: it also accepts `null`, which means
   * no limit, and Settings offers Unlimited beside its field or slider;
   * `false` for a number that holds only numbers, the default, and for the
   * other kinds. A module asks for it with `"unlimited": true` in the
   * number's type.
   */
  public readonly isUnlimited: boolean;

  /**
   * A number's minimum; `null` for the other kinds.
   */
  public readonly minimum: number | null;

  /**
   * A number's maximum; `null` for the other kinds.
   */
  public readonly maximum: number | null;

  /**
   * A number's step from its minimum; `null` for the other kinds.
   */
  public readonly step: number | null;

  /**
   * A text's or a list item's maximum length; `null` for the other kinds.
   */
  public readonly maxLength: number | null;

  /**
   * The separators that split a list's value stored as one line of text
   * into its items, in order; empty when the list names none, and for the
   * other kinds.
   */
  public readonly separators: readonly string[];

  /**
   * The command an action runs; `null` for the other kinds.
   */
  public readonly command: QualifiedName | null;

  /**
   * The label of an action's button; `null` for the other kinds.
   */
  public readonly label: string | null;

  private constructor();

  /**
   * Creates the type of a setting that is on or off.
   *
   * @returns The boolean type.
   *
   * @example
   * ```ts
   * import { SettingType } from "@noldova/desktop.protocol";
   *
   * export const type: SettingType = SettingType.boolean();
   * ```
   */
  public static boolean(): SettingType;

  /**
   * Creates the type of a setting that holds one of its options' values.
   *
   * @param options The options; at least one, with distinct values.
   * @returns The choice type.
   * @throws ArgumentException synchronously when there is no option or two
   * share a value.
   *
   * @example
   * ```ts
   * import { SettingOption, SettingType } from "@noldova/desktop.protocol";
   *
   * export const type: SettingType = SettingType.choice([new SettingOption("Light", "Light"), new SettingOption("Dark", "Dark")]);
   * ```
   */
  public static choice(options: readonly SettingOption[]): SettingType;

  /**
   * Creates the type of a dynamic choice, whose options its module's window
   * part supplies at run time. It accepts any string, since the runtime
   * never has the options to check against.
   *
   * @returns The dynamic choice type.
   *
   * @example
   * ```ts
   * import { SettingType } from "@noldova/desktop.protocol";
   *
   * export const type: SettingType = SettingType.dynamicChoice();
   * ```
   */
  public static dynamicChoice(): SettingType;

  /**
   * Creates the type of a setting that holds a number from a minimum to a
   * maximum, in whole steps from the minimum.
   *
   * @param minimum The smallest value; finite.
   * @param maximum The largest value; finite and not below the minimum.
   * @param step The distance between values; finite and positive.
   * @param isSlider Whether Settings draws the number as a slider rather
   * than a typed field, the default; JSON gives it as `"display": "slider"`.
   * @param isUnlimited Whether the number may also be `null`, unlimited,
   * which Settings offers as Unlimited; `false` by default; JSON gives it as
   * `"unlimited": true`.
   * @returns The number type.
   * @throws ArgumentException synchronously when a limit is not finite, the
   * maximum is below the minimum or the step is not positive.
   *
   * @example
   * ```ts
   * import { SettingType } from "@noldova/desktop.protocol";
   *
   * export const type: SettingType = SettingType.number(12, 18, 1);
   * export const opacity: SettingType = SettingType.number(0, 100, 5, true);
   * export const limit: SettingType = SettingType.number(0, 100, 1, false, true);
   * ```
   */
  public static number(minimum: number, maximum: number, step: number, isSlider?: boolean, isUnlimited?: boolean): SettingType;

  /**
   * Creates the type of a setting that holds a string up to a length.
   *
   * @param maxLength The longest string accepted; a positive integer.
   * @param isChecked Whether the module's window part checks a value
   * before Settings saves it; `false` by default.
   * @returns The text type.
   * @throws ArgumentException synchronously when the length is not a
   * positive integer.
   *
   * @example
   * ```ts
   * import { SettingType } from "@noldova/desktop.protocol";
   *
   * export const type: SettingType = SettingType.text(200);
   * ```
   */
  public static text(maxLength: number, isChecked?: boolean): SettingType;

  /**
   * Creates the type of a setting that holds an ordered list of non-blank
   * strings.
   *
   * @param maxLength The longest item accepted; a positive integer.
   * @param isChecked Whether the module's window part checks each item
   * before Settings saves it; `false` by default.
   * @param separators The separators that split a value stored as one
   * line of text into the list's items, such as `[";", "\n"]`; each piece
   * is trimmed and an empty one is dropped; none by default.
   * @returns The list type.
   * @throws ArgumentException synchronously when the length is not a
   * positive integer, or a separator is empty or repeated.
   *
   * @example
   * ```ts
   * import { SettingType } from "@noldova/desktop.protocol";
   *
   * export const type: SettingType = SettingType.list(260, true, [";", "\n"]);
   * ```
   */
  public static list(maxLength: number, isChecked?: boolean, separators?: readonly string[]): SettingType;

  /**
   * Creates the type of a setting that holds a list of distinct module
   * ids.
   *
   * @returns The modules type.
   *
   * @example
   * ```ts
   * import { SettingType } from "@noldova/desktop.protocol";
   *
   * export const type: SettingType = SettingType.modules();
   * ```
   */
  public static modules(): SettingType;

  /**
   * Creates the type of the setting that holds the person's key bindings.
   *
   * @returns The key bindings type.
   *
   * @example
   * ```ts
   * import { SettingType } from "@noldova/desktop.protocol";
   *
   * export const type: SettingType = SettingType.keyBindings();
   * ```
   */
  public static keyBindings(): SettingType;

  /**
   * Creates the type of the setting that holds the spelling languages.
   *
   * @returns The languages type.
   *
   * @example
   * ```ts
   * import { SettingType } from "@noldova/desktop.protocol";
   *
   * export const type: SettingType = SettingType.languages();
   * ```
   */
  public static languages(): SettingType;

  /**
   * Creates the type of a setting whose row is a button that runs a
   * command.
   *
   * @param command The command the button runs, without arguments.
   * @param label The button's label; not blank.
   * @returns The action type.
   * @throws ArgumentException synchronously when the label is blank.
   *
   * @example
   * ```ts
   * import { QualifiedName, SettingType } from "@noldova/desktop.protocol";
   *
   * export const type: SettingType = SettingType.action(QualifiedName.parse("notes.openTemplates"), "Open templates");
   * ```
   */
  public static action(command: QualifiedName, label: string): SettingType;

  /**
   * Reads a type from its wire form: `kind` and the fields of that kind; a
   * choice has either `options` or `dynamic: true`, a number may have
   * `display: "slider"` and `unlimited: true`, a text may have `checked: true`, and a list has
   * `maxLength` and may have
   * `checked: true` and `split`, its separators.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The type.
   * @throws JsonException synchronously when the kind is unknown, a field of
   * the kind is missing or invalid, a choice has both `options` and
   * `dynamic` or a `dynamic` other than `true`, a number has a `display`
   * other than `"slider"` or an `unlimited` other than `true`, a text or a
   * list has a `checked` other than
   * `true`, a list's `split` holds an empty or
   * repeated separator, or a field of another kind is present.
   *
   * @example
   * ```ts
   * import { SettingType } from "@noldova/desktop.protocol";
   *
   * export const type: SettingType = SettingType.fromJson({ kind: "Number", minimum: 12, maximum: 18, step: 1 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): SettingType;

  /**
   * Tells whether a value fits the type: a boolean; one of the options'
   * values, or any string for a dynamic choice; a number within the limits on a step, or `null`
   * for a number that may be unlimited; a string within the
   * length; a list of distinct, non-blank strings; an object from
   * command names to `null` or a key `KeyChord.canBind` accepts for the
   * command; for an action, only `null`; or, for a list, an array of
   * non-blank strings, each within the item length.
   *
   * @param value The value.
   * @returns Whether the type accepts it.
   *
   * @example
   * ```ts
   * import { SettingType } from "@noldova/desktop.protocol";
   *
   * export const accepted: boolean = SettingType.number(12, 18, 1).accepts(14);
   * ```
   */
  public accepts(value: JsonValue): boolean;

  /**
   * Whether a value is an option the running app hides, so Settings shows
   * the setting's default in its place.
   *
   * @param value The value.
   * @returns Whether it is a hidden option's value.
   *
   * @example
   * ```ts
   * import { SettingCondition, SettingOption, SettingType } from "@noldova/desktop.protocol";
   *
   * const close: SettingOption = new SettingOption("Close", "Close the window", SettingCondition.BrowserModule, true);
   * export const isHidden: boolean = SettingType.choice([new SettingOption("Keep", "Keep it"), close]).hides("Close");
   * ```
   */
  public hides(value: JsonValue): boolean;

  /**
   * Returns the wire form.
   *
   * @returns The `kind` field and the fields of that kind.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { SettingType } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = SettingType.text(200).toJson();
   * ```
   */
  public toJson(): JsonObject;

  /**
   * Reads a stored value as this type holds it: a list with separators
   * reads a string, as a text setting turned into a list leaves it, as its
   * items, split on every separator, trimmed, with empty pieces dropped;
   * any other value, and every value of the other kinds, is returned as
   * it is. {@link accepts} then decides whether the result fits.
   *
   * @param value The stored value.
   * @returns The value as the type holds it.
   *
   * @example
   * ```ts
   * import type { JsonValue } from "@noldova/context.json";
   * import { SettingType } from "@noldova/desktop.protocol";
   *
   * export const items: JsonValue = SettingType.list(260, false, [";", "\n"]).fromStored("*.log; dist\nbuild");
   * ```
   */
  public fromStored(value: JsonValue): JsonValue;
}

/**
 * One object of a setting scope, such as one conversation: the scope's name
 * and the object's id. A value set for it overrides the values of the
 * scopes that enclose it.
 */
export declare class SettingScope {
  /**
   * The scope's name, which the module that owns the objects declares.
   */
  public readonly name: QualifiedName;

  /**
   * The object's id, as its owner defines it.
   */
  public readonly id: string;

  /**
   * Creates the scope reference.
   *
   * @param name The scope's name.
   * @param id The object's id; not blank.
   * @throws ArgumentException synchronously when the id is blank.
   *
   * @example
   * ```ts
   * import { QualifiedName, SettingScope } from "@noldova/desktop.protocol";
   *
   * export const scope: SettingScope = new SettingScope(QualifiedName.parse("chat.conversation"), "c42");
   * ```
   */
  public constructor(name: QualifiedName, id: string);

  /**
   * Reads a scope reference from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The scope reference.
   * @throws JsonException synchronously when the name is not a qualified
   * name, the id is blank, or another field is present.
   *
   * @example
   * ```ts
   * import { SettingScope } from "@noldova/desktop.protocol";
   *
   * export const scope: SettingScope = SettingScope.fromJson({ name: "chat.conversation", id: "c42" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): SettingScope;

  /**
   * Tells whether another reference names the same object of the same
   * scope.
   *
   * @param other The other reference, or `null`.
   * @returns Whether both name the same scope and id.
   *
   * @example
   * ```ts
   * import { QualifiedName, SettingScope } from "@noldova/desktop.protocol";
   *
   * const name: QualifiedName = QualifiedName.parse("chat.conversation");
   * export const same: boolean = new SettingScope(name, "c42").equals(new SettingScope(name, "c42"));
   * ```
   */
  public equals(other: SettingScope | null): boolean;

  /**
   * Returns the wire form.
   *
   * @returns The `name` and `id` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { QualifiedName, SettingScope } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new SettingScope(QualifiedName.parse("chat.conversation"), "c42").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A setting's definition: what it is, the values it accepts, its default,
 * where its value is kept, the scopes that may override it, and where
 * Settings shows it. A module declares its own in `settings.json`; the
 * shell declares its own the same way.
 */
export declare class SettingDefinition {
  /**
   * The setting's name, `<owner>.<name>`.
   */
  public readonly name: QualifiedName;

  /**
   * The title people see.
   */
  public readonly title: string;

  /**
   * What the setting does, in a sentence.
   */
  public readonly description: string;

  /**
   * The values it accepts.
   */
  public readonly type: SettingType;

  /**
   * The value in effect when none is set.
   */
  public readonly defaultValue: JsonValue;

  /**
   * Whether the value is kept per device or shared.
   */
  public readonly locality: SettingLocality;

  /**
   * The scopes whose objects may override the application's value; none
   * for a device setting.
   */
  public readonly scopes: readonly QualifiedName[];

  /**
   * The Settings page that shows it.
   */
  public readonly page: string;

  /**
   * The group on that page.
   */
  public readonly group: string;

  /**
   * What the app must have for the setting to show, or `null` when it shows
   * in every app. An app without it hides the setting from the person, while
   * its value and what reads it stay as they are.
   */
  public readonly shownWith: SettingCondition | null;

  /**
   * The value of another setting this one shows with, or `null` when it
   * shows whatever the others are. While the other setting has another
   * value, this one is hidden from the person and keeps its own value.
   */
  public readonly shownWhile: SettingMatch | null;

  /**
   * The platforms the setting shows on, of `windows`, `macos` and `linux`,
   * or `null` when it shows on every one. On another platform it is hidden
   * from the person, while its value and what reads it stay as they are.
   */
  public readonly platforms: readonly string[] | null;

  /**
   * Creates the definition.
   *
   * @param name The setting's name.
   * @param title The title; not blank, and it may name keys by
   * `{key:<chord>}` tokens, as `KeyText` reads them.
   * @param description The description; not blank, and it may name keys by
   * `{key:<chord>}` tokens.
   * @param type The values it accepts.
   * @param defaultValue The default; a value the type accepts.
   * @param locality Where the value is kept.
   * @param scopes The scopes that may override it; distinct, and none for a
   * device setting.
   * @param page The Settings page; not blank.
   * @param group The group on the page; not blank.
   * @param shownWith What the app must have for the setting to show; `null`
   * by default, when it shows in every app.
   * @param shownWhile The value of another setting it shows with; `null` by
   * default, when it always shows.
   * @param platforms The platforms it shows on, at least one of `windows`,
   * `macos` and `linux`, each once; `null` by default, when it shows on
   * every one.
   * @throws ArgumentException synchronously when a text is blank, the type
   * does not accept the default, the scopes repeat or are given for a
   * device setting, the setting would show with a value of its own, or the
   * platforms are none, repeated or unknown.
   *
   * @example
   * ```ts
   * import { QualifiedName, SettingDefinition, SettingLocality, SettingType } from "@noldova/desktop.protocol";
   *
   * export const definition: SettingDefinition = new SettingDefinition(
   *   QualifiedName.parse("chat.sendWithEnter"), "Send with Enter", "Sends a message when Enter is pressed.",
   *   SettingType.boolean(), true, SettingLocality.Shared, [QualifiedName.parse("chat.conversation")], "Chat", "Composer");
   * ```
   */
  public constructor(
    name: QualifiedName,
    title: string,
    description: string,
    type: SettingType,
    defaultValue: JsonValue,
    locality: SettingLocality,
    scopes: readonly QualifiedName[],
    page: string,
    group: string,
    shownWith?: SettingCondition | null,
    shownWhile?: SettingMatch | null,
    platforms?: readonly string[] | null);

  /**
   * Reads a definition from its wire form, the form `settings.json` uses.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The definition.
   * @throws JsonException synchronously when a field is missing or invalid
   * or another field is present.
   *
   * @example
   * ```ts
   * import { SettingDefinition } from "@noldova/desktop.protocol";
   *
   * export const definition: SettingDefinition = SettingDefinition.fromJson({
   *   name: "chat.sendWithEnter", title: "Send with Enter", description: "Sends a message when Enter is pressed.",
   *   type: { kind: "Boolean" }, default: true, locality: "Shared", scopes: [], page: "Chat", group: "Composer"
   * });
   * ```
   */
  public static fromJson(value: unknown, path?: string): SettingDefinition;

  /**
   * Tells whether objects of a scope may override the setting.
   *
   * @param scope The scope's name.
   * @returns Whether the setting lists the scope.
   *
   * @example
   * ```ts
   * import { QualifiedName, SettingDefinition, SettingLocality, SettingType } from "@noldova/desktop.protocol";
   *
   * const conversation: QualifiedName = QualifiedName.parse("chat.conversation");
   * export const scoped: boolean = new SettingDefinition(
   *   QualifiedName.parse("chat.sendWithEnter"), "Send with Enter", "Sends a message when Enter is pressed.",
   *   SettingType.boolean(), true, SettingLocality.Shared, [conversation], "Chat", "Composer").isScopedBy(conversation);
   * ```
   */
  public isScopedBy(scope: QualifiedName): boolean;

  /**
   * Returns the wire form.
   *
   * @returns The fields `fromJson` reads.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { QualifiedName, SettingDefinition, SettingLocality, SettingType } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new SettingDefinition(
   *   QualifiedName.parse("chat.sendWithEnter"), "Send with Enter", "Sends a message when Enter is pressed.",
   *   SettingType.boolean(), true, SettingLocality.Shared, [], "Chat", "Composer").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Which value of a setting is meant: the setting, the scope object it is
 * set for or `null` for the application, and the device for a device
 * setting. The payload of `desktop.resetSetting`.
 */
export declare class SettingKey {
  /**
   * The setting's name.
   */
  public readonly name: QualifiedName;

  /**
   * The scope object, or `null` for the application.
   */
  public readonly scope: SettingScope | null;

  /**
   * The device, for a device setting; `null` otherwise.
   */
  public readonly device: string | null;

  /**
   * Creates the key.
   *
   * @param name The setting's name.
   * @param scope The scope object; `null` by default, the application.
   * @param device The device; `null` by default. Not blank when given.
   * @throws ArgumentException synchronously when the device is blank.
   *
   * @example
   * ```ts
   * import { QualifiedName, SettingKey } from "@noldova/desktop.protocol";
   *
   * export const key: SettingKey = new SettingKey(QualifiedName.parse("desktop.doNotDisturb"), null, "1b4e28ba-2fa1-41d2-883f-0016d3cca427");
   * ```
   */
  public constructor(name: QualifiedName, scope?: SettingScope | null, device?: string | null);

  /**
   * Reads a key from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The key.
   * @throws JsonException synchronously when the name is missing or not a
   * qualified name, the scope or device is invalid, or another field is
   * present.
   *
   * @example
   * ```ts
   * import { SettingKey } from "@noldova/desktop.protocol";
   *
   * export const key: SettingKey = SettingKey.fromJson({ name: "chat.sendWithEnter", scope: { name: "chat.conversation", id: "c42" } });
   * ```
   */
  public static fromJson(value: unknown, path?: string): SettingKey;

  /**
   * Returns the wire form.
   *
   * @returns The `name` field, and the `scope` and `device` fields when
   * given.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { QualifiedName, SettingKey } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new SettingKey(QualifiedName.parse("desktop.mode")).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A change to a setting's value for a key, the payload of
 * `desktop.settingsChanged`: the value now in effect and whether a value is
 * stored for the key, false after a reset.
 */
export declare class SettingChange {
  /**
   * Which value changed.
   */
  public readonly key: SettingKey;

  /**
   * The value now in effect for the key.
   */
  public readonly value: JsonValue;

  /**
   * Whether a value is stored for the key: true after a set, false after a
   * reset, when the value comes from an enclosing scope or the default.
   */
  public readonly isSet: boolean;

  /**
   * Creates the change.
   *
   * @param key Which value changed.
   * @param value The value now in effect for the key.
   * @param isSet Whether a value is stored for the key.
   *
   * @example
   * ```ts
   * import { QualifiedName, SettingChange, SettingKey } from "@noldova/desktop.protocol";
   *
   * export const change: SettingChange = new SettingChange(new SettingKey(QualifiedName.parse("desktop.mode")), "System", false);
   * ```
   */
  public constructor(key: SettingKey, value: JsonValue, isSet: boolean);

  /**
   * Reads a change from its wire form: the key's fields, `value` and `isSet`.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The change.
   * @throws JsonException synchronously when `value` or `isSet` is missing
   * or invalid, the key is invalid, or another field is present.
   *
   * @example
   * ```ts
   * import { SettingChange } from "@noldova/desktop.protocol";
   *
   * export const change: SettingChange = SettingChange.fromJson({ name: "desktop.mode", value: "Dark", isSet: true });
   * ```
   */
  public static fromJson(value: unknown, path?: string): SettingChange;

  /**
   * Returns the wire form.
   *
   * @returns The key's fields, `value` and `isSet`.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { QualifiedName, SettingChange, SettingKey } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new SettingChange(new SettingKey(QualifiedName.parse("desktop.mode")), "Dark", true).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A setting's value for a key: the payload of `desktop.setSetting`.
 */
export declare class SettingValue {
  /**
   * Which value.
   */
  public readonly key: SettingKey;

  /**
   * The value.
   */
  public readonly value: JsonValue;

  /**
   * The shortcuts, list or checkbox selection the window edited, absent for a replacement.
   */
  public readonly base: JsonValue | undefined;

  /**
   * Creates the value.
   *
   * @param key Which value.
   * @param value The value.
   * @param base The original shortcuts, list or checkbox selection for an edit.
   * The runtime applies only changed commands, changed selections or one
   * list addition, removal or correction to the latest value.
   *
   * @example
   * ```ts
   * import { QualifiedName, SettingKey, SettingValue } from "@noldova/desktop.protocol";
   *
   * export const value: SettingValue = new SettingValue(new SettingKey(QualifiedName.parse("desktop.mode")), "Dark");
   * ```
   */
  public constructor(key: SettingKey, value: JsonValue, base?: JsonValue);

  /**
   * Reads a value from its wire form: the key's fields, `value` and optional `base`.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The value.
   * @throws JsonException synchronously when `value` is missing, the key is
   * invalid, or another field is present.
   *
   * @example
   * ```ts
   * import { SettingValue } from "@noldova/desktop.protocol";
   *
   * export const value: SettingValue = SettingValue.fromJson({ name: "desktop.mode", value: "Dark" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): SettingValue;

  /**
   * Returns the wire form.
   *
   * @returns The key's fields, `value` and optional `base`.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { QualifiedName, SettingKey, SettingValue } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new SettingValue(new SettingKey(QualifiedName.parse("desktop.mode")), "Dark").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A setting's value in effect for the application or for a key, and whether
 * a value is stored for it. The answer of `desktop.readSetting`.
 */
export declare class SettingEntry {
  /**
   * The setting's name.
   */
  public readonly name: QualifiedName;

  /**
   * The value in effect.
   */
  public readonly value: JsonValue;

  /**
   * Whether a value is stored for the application or the key; `false` when
   * the value comes from an enclosing scope or the default.
   */
  public readonly isSet: boolean;

  /**
   * Creates the entry.
   *
   * @param name The setting's name.
   * @param value The value in effect.
   * @param isSet Whether a value is set.
   *
   * @example
   * ```ts
   * import { QualifiedName, SettingEntry } from "@noldova/desktop.protocol";
   *
   * export const entry: SettingEntry = new SettingEntry(QualifiedName.parse("desktop.mode"), "System", false);
   * ```
   */
  public constructor(name: QualifiedName, value: JsonValue, isSet: boolean);

  /**
   * Reads an entry from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The entry.
   * @throws JsonException synchronously when a field is missing or invalid
   * or another field is present.
   *
   * @example
   * ```ts
   * import { SettingEntry } from "@noldova/desktop.protocol";
   *
   * export const entry: SettingEntry = SettingEntry.fromJson({ name: "desktop.mode", value: "Dark", isSet: true });
   * ```
   */
  public static fromJson(value: unknown, path?: string): SettingEntry;

  /**
   * Returns the wire form.
   *
   * @returns The `name`, `value` and `isSet` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { QualifiedName, SettingEntry } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new SettingEntry(QualifiedName.parse("desktop.mode"), "System", false).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The answer of `desktop.settings`: every setting's definition and its entry
 * for the application.
 */
export declare class SettingsSnapshot {
  /**
   * The definitions.
   */
  public readonly definitions: readonly SettingDefinition[];

  /**
   * The entries, each for a defined setting.
   */
  public readonly entries: readonly SettingEntry[];

  /**
   * The defined settings the window leaves out of Settings and its searches,
   * since the app lacks what they show with.
   */
  public readonly hidden: readonly QualifiedName[];

  /**
   * Creates the snapshot.
   *
   * @param definitions The definitions; distinct names.
   * @param entries The entries; distinct, each naming a definition.
   * @param hidden The settings that don't show; distinct, each naming a
   * definition, and none by default.
   * @throws ArgumentException synchronously when a name repeats, or an entry
   * or a hidden setting names no definition.
   *
   * @example
   * ```ts
   * import { SettingsSnapshot } from "@noldova/desktop.protocol";
   *
   * export const snapshot: SettingsSnapshot = new SettingsSnapshot([], []);
   * ```
   */
  public constructor(definitions: readonly SettingDefinition[], entries: readonly SettingEntry[], hidden?: readonly QualifiedName[]);

  /**
   * Reads a snapshot from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The snapshot.
   * @throws JsonException synchronously when a list is missing, an item is
   * invalid, a name repeats, an entry or a hidden setting names no
   * definition, or another field is present.
   *
   * @example
   * ```ts
   * import { SettingsSnapshot } from "@noldova/desktop.protocol";
   *
   * export const snapshot: SettingsSnapshot = SettingsSnapshot.fromJson({ definitions: [], entries: [] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): SettingsSnapshot;

  /**
   * Returns the wire form.
   *
   * @returns The `definitions` and `entries` fields, and `hidden` when a
   * setting is.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { SettingsSnapshot } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new SettingsSnapshot([], []).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of `desktop.settings`: the device whose device settings the
 * answer gives. The main process sets it for a window.
 */
export declare class SettingsQuery {
  /**
   * The device, or `null`, when device settings are at their defaults.
   */
  public readonly device: string | null;

  /**
   * Creates the query.
   *
   * @param device The device, or `null`; not blank when given.
   * @throws ArgumentException synchronously when the device is blank.
   *
   * @example
   * ```ts
   * import { SettingsQuery } from "@noldova/desktop.protocol";
   *
   * export const query: SettingsQuery = new SettingsQuery("1b4e28ba-2fa1-41d2-883f-0016d3cca427");
   * ```
   */
  public constructor(device: string | null);

  /**
   * Reads a query from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The query.
   * @throws JsonException synchronously when the device is blank or another
   * field is present.
   *
   * @example
   * ```ts
   * import { SettingsQuery } from "@noldova/desktop.protocol";
   *
   * export const query: SettingsQuery = SettingsQuery.fromJson({ device: "1b4e28ba-2fa1-41d2-883f-0016d3cca427" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): SettingsQuery;

  /**
   * Returns the wire form.
   *
   * @returns The `device` field when given.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { SettingsQuery } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new SettingsQuery(null).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Formats a date by a pattern, the form the shell's `desktop.timeFormat` and
 * `desktop.dateTimeFormat` settings take, so every part shows dates the same
 * way. The tokens are `yyyy` `yy` `MMMM` `MMM` `MM` `M` `dd` `d` `EEEE` `EEE`
 * `HH` `H` `hh` `h` `mm` `ss` and `a`, in local time, with British English
 * month and weekday names and `AM` or `PM` for `a`; text in single quotes
 * shows as it is, and everything else stays.
 */
export declare class DatePattern {
  /**
   * Formats a date by a pattern.
   *
   * @param date The date, shown in local time.
   * @param pattern The pattern, such as `d MMM yyyy, HH:mm`.
   * @returns The formatted text.
   *
   * @example
   * ```ts
   * import { DatePattern } from "@noldova/desktop.protocol";
   *
   * export const shown: string = DatePattern.format(new Date(2026, 8, 10, 13, 5), "'at' h:mm a");
   * ```
   */
  public static format(date: Date, pattern: string): string;

  /**
   * Tells whether a pattern shows a 12-hour clock: it has an `hh`, `h` or
   * `a` token outside quotes.
   *
   * @param pattern The pattern.
   * @returns `true` for a 12-hour clock.
   *
   * @example
   * ```ts
   * import { DatePattern } from "@noldova/desktop.protocol";
   *
   * export const isTwelveHour: boolean = DatePattern.isTwelveHour("h:mm a");
   * ```
   */
  public static isTwelveHour(pattern: string): boolean;
}

/**
 * One key a chord ends with: a letter, a digit, a punctuation key, a named
 * key or a function key. Letters match the key's value, falling back to the
 * physical key when the layout's value is not a Latin letter; digits,
 * punctuation and Space match the physical key, since Shift and layouts
 * change their value; named and function keys match their value.
 */
export declare class KeyName {
  /**
   * The key's name in a chord's text, such as `K`, `1`, `Comma`, `Enter` or
   * `F2`.
   */
  public readonly token: string;

  /**
   * Whether the key is one of F1 to F24.
   */
  public readonly isFunctionKey: boolean;

  /**
   * The key's name in `aria-keyshortcuts`: its `KeyboardEvent.key` value, such
   * as `K`, `ArrowUp` or `,`, and `Space` for the space bar.
   */
  public readonly ariaKey: string;

  private constructor();

  /**
   * Finds a key by its name.
   *
   * @param token The name, as a chord's text writes it.
   * @returns The key, or `undefined` when the name is not one.
   *
   * @example
   * ```ts
   * import { KeyName } from "@noldova/desktop.protocol";
   *
   * export const comma: KeyName | undefined = KeyName.find("Comma");
   * ```
   */
  public static find(token: string): KeyName | undefined;

  /**
   * Finds the key a keyboard event reports, by the same rules as `matches`.
   *
   * @param stroke The key a keyboard event reports.
   * @returns The key, or `undefined` for a key no chord names, such as a
   * modifier pressed alone.
   *
   * @example
   * ```ts
   * import { KeyName } from "@noldova/desktop.protocol";
   *
   * export const pressed: KeyName | undefined = KeyName.fromStroke({ key: "<", code: "Comma", ctrlKey: false, altKey: false, shiftKey: true, metaKey: false });
   * ```
   */
  public static fromStroke(stroke: IKeyStroke): KeyName | undefined;

  /**
   * Tells whether a stroke is this key, whatever modifiers it has.
   *
   * @param stroke The key a keyboard event reports.
   * @returns `true` when the stroke is this key.
   *
   * @example
   * ```ts
   * import { KeyName } from "@noldova/desktop.protocol";
   *
   * export const isK: boolean = KeyName.find("K")?.matches({ key: "k", code: "KeyK", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false }) === true;
   * ```
   */
  public matches(stroke: IKeyStroke): boolean;

  /**
   * Returns what menus show for the key.
   *
   * @param isMac Whether to follow macOS's convention, which shows symbols
   * such as `↩` for Enter.
   * @returns The label.
   *
   * @example
   * ```ts
   * import { KeyName } from "@noldova/desktop.protocol";
   *
   * export const label: string | undefined = KeyName.find("Escape")?.label(false);
   * ```
   */
  public label(isMac: boolean): string;
}

/**
 * A key with its modifiers, written as text such as `Mod+Shift+K`: any of
 * `Mod`, `Ctrl`, `Alt` and `Shift` joined by `+` to one key. `Mod` is Ctrl
 * on Windows and Linux and Cmd on macOS; `Ctrl` is Control everywhere. There
 * is no token for the Windows, Super or Meta key.
 */
export declare class KeyChord {
  /**
   * Whether the chord holds Mod: Ctrl on Windows and Linux, Cmd on macOS.
   */
  public readonly hasMod: boolean;

  /**
   * Whether the chord holds Control.
   */
  public readonly hasCtrl: boolean;

  /**
   * Whether the chord holds Alt, or Option on macOS.
   */
  public readonly hasAlt: boolean;

  /**
   * Whether the chord holds Shift.
   */
  public readonly hasShift: boolean;

  /**
   * The key of the first press.
   */
  public readonly key: KeyName;

  /**
   * The chord's text with its modifiers in the order Mod, Ctrl, Alt, Shift.
   */
  public readonly text: string;

  /**
   * The second press, or `null` for a single key.
   */
  public readonly second: KeyChord | null;

  /**
   * The first press alone. A single key returns itself.
   */
  public get first(): KeyChord;

  /**
   * Whether the chord could take typing: it has no Mod, Ctrl or Alt and is
   * not a function key, such as `K`, `Shift+K` or `Enter`.
   */
  public get isTypingKey(): boolean;

  private constructor();

  /**
   * Reads a chord from its text without throwing, for checks that only need
   * to know whether the text is a chord.
   *
   * @param text The chord, such as `Mod+Shift+K`.
   * @returns The chord, or `null` when `parse` would refuse the text.
   *
   * @example
   * ```ts
   * import { KeyChord } from "@noldova/desktop.protocol";
   *
   * export const chord: KeyChord | null = KeyChord.find("Mod+Shift+K");
   * ```
   */
  public static find(text: string): KeyChord | null;

  /**
   * Reads a command binding of one or two presses. The first of two
   * needs Mod, Ctrl or Alt. Escape cancels a wait.
   *
   * @param text One key or two separated by a space.
   * @returns The binding or `null` for invalid text.
   *
   * @example
   * ```ts
   * import { KeyChord } from "@noldova/desktop.protocol";
   *
   * export const pair: KeyChord | null = KeyChord.findBinding("Mod+E D");
   * ```
   */
  public static findBinding(text: string): KeyChord | null;

  /**
   * Reads a chord from its text, with its modifiers in any order.
   *
   * @param text The chord, such as `Mod+Shift+K`.
   * @param parameterName The parameter a failure names; `key` by default.
   * @returns The chord.
   * @throws ArgumentException synchronously when the text is not a chord: an
   * unknown or repeated modifier, an unknown key, or both Mod and Ctrl.
   *
   * @example
   * ```ts
   * import { KeyChord } from "@noldova/desktop.protocol";
   *
   * export const chord: KeyChord = KeyChord.parse("Shift+Mod+K");
   * ```
   */
  public static parse(text: string, parameterName?: string): KeyChord;

  /**
   * Reads a command default. For two presses such as `Mod+E D`, the
   * first needs Mod, Ctrl or Alt and both must be free of reserved keys.
   * A single press needs
   * Mod, Ctrl or Alt, or a function key, so that typing is never taken, and
   * must not be a key that editing or the operating system owns on any
   * platform: Mod+A, C, V, X, Z and Y and Mod+Shift+Z; on macOS Mod+Q, W,
   * H, M, Comma, Tab and Space and Mod+Alt+Escape; on Windows and Linux
   * Alt+F4, Alt+Tab and Mod+Escape.
   *
   * @param text The chord.
   * @param parameterName The parameter a failure names; `key` by default.
   * @returns The chord.
   * @throws ArgumentException synchronously when the text is not a chord,
   * has no modifier that guards typing, or is reserved; the message says
   * which.
   *
   * @example
   * ```ts
   * import { KeyChord } from "@noldova/desktop.protocol";
   *
   * export const chord: KeyChord = KeyChord.parseDefault("Mod+Alt+N");
   * ```
   */
  public static parseDefault(text: string, parameterName?: string): KeyChord;

  /**
   * Reads the chord a keyboard event presses on a platform, as the person
   * records a key. On Windows and Linux Ctrl reads as Mod; on macOS Cmd reads
   * as Mod and Control as Ctrl.
   *
   * @param stroke The key a keyboard event reports.
   * @param platform The platform, as in `process.platform`.
   * @returns The chord, or `null` when no chord can name the stroke: a key
   * the chords do not name, such as a modifier pressed alone, the Windows,
   * Super or Meta key on Windows and Linux, or Control and Cmd together on
   * macOS.
   *
   * @example
   * ```ts
   * import { KeyChord } from "@noldova/desktop.protocol";
   *
   * export const chord: KeyChord | null = KeyChord.fromStroke({ key: "k", code: "KeyK", ctrlKey: false, altKey: false, shiftKey: true, metaKey: true }, "darwin");
   * ```
   */
  public static fromStroke(stroke: IKeyStroke, platform: string): KeyChord | null;

  /**
   * Finds who owns the chord when editing or an operating system reserves it
   * on any platform.
   *
   * @param command The command the chord would be bound to, whose being a
   * shell command frees Mod+W and Mod+Comma; `null` for a module's default.
   * @returns `editing`, `macOS` or `Windows and Linux`, or `null` when the
   * chord is free.
   *
   * @example
   * ```ts
   * import { KeyChord } from "@noldova/desktop.protocol";
   *
   * export const owner: string | null = KeyChord.parse("Ctrl+C").findReservedOwner(null);
   * ```
   */
  public findReservedOwner(command: QualifiedName | null): string | null;

  /**
   * Tells whether the person may bind the chord to a command. A binding
   * follows the rules of `parseDefault`, except that a shell command may also
   * take Mod+W and Mod+Comma, which the shell handles itself.
   *
   * @param command The command.
   * @returns `true` when the chord does not take typing and nothing reserves
   * it for the command.
   *
   * @example
   * ```ts
   * import { KeyChord, QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const isAllowed: boolean = KeyChord.parse("Mod+Comma").canBind(QualifiedName.parse("notes.create"));
   * ```
   */
  public canBind(command: QualifiedName): boolean;

  /**
   * Tells whether a keyboard event is this chord on a platform. The
   * modifiers must match exactly.
   *
   * @param stroke The key a keyboard event reports.
   * @param platform The platform, as in `process.platform`; `darwin` reads
   * Mod as Cmd.
   * @returns `true` for a matching single press. A pair always returns `false`.
   *
   * @example
   * ```ts
   * import { KeyChord } from "@noldova/desktop.protocol";
   *
   * export const pressed: boolean = KeyChord.parse("Mod+K").matches({ key: "k", code: "KeyK", ctrlKey: false, altKey: false, shiftKey: false, metaKey: true }, "darwin");
   * ```
   */
  public matches(stroke: IKeyStroke, platform: string): boolean;

  /**
   * Tells whether two chords are the same keys on a platform: on Windows and
   * Linux Mod and Ctrl are the same key.
   *
   * @param other The other chord.
   * @param platform The platform, as in `process.platform`.
   * @returns `true` when all presses match in order on that platform.
   *
   * @example
   * ```ts
   * import { KeyChord } from "@noldova/desktop.protocol";
   *
   * export const same: boolean = KeyChord.parse("Mod+K").isSameOn(KeyChord.parse("Ctrl+K"), "win32");
   * ```
   */
  public isSameOn(other: KeyChord, platform: string): boolean;

  /**
   * Returns what menus show for the chord, by the platform's convention:
   * macOS symbols in the order ⌃⌥⇧⌘ followed by the key, such as `⌥⇧⌘K`;
   * elsewhere names joined by `+`, such as `Ctrl+Alt+Shift+K`.
   *
   * @param platform The platform, as in `process.platform`.
   * @returns The label.
   *
   * @example
   * ```ts
   * import { KeyChord } from "@noldova/desktop.protocol";
   *
   * export const label: string = KeyChord.parse("Mod+Shift+K").label("darwin");
   * ```
   */
  public label(platform: string): string;

  /**
   * Returns the chord in the form of the `aria-keyshortcuts` attribute: the
   * modifiers' key names, `Control`, `Alt`, `Shift` and on macOS `Meta`, then
   * the key's `KeyboardEvent.key` value, joined by `+`, such as
   * `Shift+Meta+ArrowUp` on macOS and `Control+Shift+ArrowUp` elsewhere.
   *
   * @param platform The platform, as in `process.platform`.
   * @returns The attribute's value for the chord.
   *
   * @example
   * ```ts
   * import { KeyChord } from "@noldova/desktop.protocol";
   *
   * export const keys: string = KeyChord.parse("Mod+Shift+ArrowUp").ariaKeyShortcuts("linux");
   * ```
   */
  public ariaKeyShortcuts(platform: string): string;

  /**
   * Returns the chord's text.
   *
   * @returns The text, as `text` holds it.
   *
   * @example
   * ```ts
   * import { KeyChord } from "@noldova/desktop.protocol";
   *
   * export const text: string = KeyChord.parse("Shift+Mod+K").toString();
   * ```
   */
  public toString(): string;
}

/**
 * Text that names keys by tokens, such as `Send with {key:Mod+Enter}`: each
 * `{key:<chord>}` holds a chord as `KeyChord` reads it, and shows as that
 * chord in words: on Windows and Linux as `KeyChord.label` gives it, such as
 * `Send with Ctrl+Enter`, and on macOS with `Control`, `Option`, `Shift` and
 * `Cmd` in that order joined by `+` to the key, such as `Send with
 * Cmd+Enter`. Text without a token, braces that don't form one, and a token
 * that names no key stay as they are.
 */
export declare class KeyText {
  /**
   * Returns a text with each key token replaced by its chord in words on a
   * platform.
   *
   * @param text The text.
   * @param platform The platform, as in `process.platform`.
   * @returns The text people see there.
   *
   * @example
   * ```ts
   * import { KeyText } from "@noldova/desktop.protocol";
   *
   * export const title: string = KeyText.format("Send with {key:Mod+Enter}", "darwin");
   * ```
   */
  public static format(text: string, platform: string): string;
}

/**
 * A command a runtime part registered, as `desktop.commands` reports it.
 */
export declare class CommandInfo {
  /**
   * The command's name, `<module id>.<name>`.
   */
  public readonly name: QualifiedName;

  /**
   * What menus and search show for the command.
   */
  public readonly title: string;

  /**
   * The command's icon, a Material Symbols name; `null` when it has none.
   */
  public readonly icon: string | null;

  /**
   * The key the command asks for, or `null`.
   */
  public readonly defaultKey: KeyChord | null;

  /**
   * Whether the command can run now, for any arguments.
   */
  public readonly isEnabled: boolean;

  /**
   * Whether the command is checked, for any arguments; `null` when it is
   * not a command that is checked or unchecked.
   */
  public readonly isChecked: boolean | null;

  /**
   * Creates the information.
   *
   * @param name The command's name.
   * @param title The title; not whitespace only.
   * @param icon The icon, not whitespace only, or `null`.
   * @param defaultKey The default key, or `null`.
   * @param isEnabled Whether the command can run now; `true` by default.
   * @param isChecked Whether it is checked, or `null`, the default, when it
   * is not checkable.
   * @throws ArgumentException synchronously when the title or the icon is
   * blank.
   *
   * @example
   * ```ts
   * import { CommandInfo, KeyChord, QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const command: CommandInfo = new CommandInfo(QualifiedName.parse("clock.tick"), "Tick", "timer", KeyChord.parseDefault("Mod+Alt+T"));
   * export const paused: CommandInfo = new CommandInfo(QualifiedName.parse("clock.pause"), "Pause", null, null, true, false);
   * ```
   */
  public constructor(name: QualifiedName, title: string, icon: string | null, defaultKey: KeyChord | null, isEnabled?: boolean, isChecked?: boolean | null);

  /**
   * Reads the information from its wire form. Unknown fields are ignored.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The information.
   * @throws JsonException synchronously when `name` or `title` is missing or
   * invalid, or `icon`, `defaultKey`, `isEnabled` or `isChecked` is invalid;
   * its path names the field.
   *
   * @example
   * ```ts
   * import { CommandInfo } from "@noldova/desktop.protocol";
   *
   * export const command: CommandInfo = CommandInfo.fromJson({ name: "clock.tick", title: "Tick", defaultKey: "Mod+Alt+T", isEnabled: false });
   * ```
   */
  public static fromJson(value: unknown, path?: string): CommandInfo;

  /**
   * Returns the wire form.
   *
   * @returns The `name` and `title` fields, `icon` and `defaultKey` when the
   * command has them, `isEnabled` only when it is `false`, and `isChecked`
   * when the command is checkable.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { CommandInfo, QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new CommandInfo(QualifiedName.parse("clock.tick"), "Tick", null, null).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The runtime commands of the active modules, in registration order, with
 * their state: the answer to `desktop.commands` and the payload of
 * `desktop.commandsChanged`.
 */
export declare class CommandList {
  /**
   * The commands.
   */
  public readonly commands: readonly CommandInfo[];

  /**
   * The runtime's count of command changes when the list was taken; a list
   * with a greater sequence is newer.
   */
  public readonly sequence: number;

  /**
   * Creates the list.
   *
   * @param commands The commands, copied.
   * @param sequence The count of changes; a whole number from 0.
   * @throws ArgumentException synchronously when the sequence is not a whole
   * number from 0.
   *
   * @example
   * ```ts
   * import { CommandList } from "@noldova/desktop.protocol";
   *
   * export const list: CommandList = new CommandList([], 0);
   * ```
   */
  public constructor(commands: readonly CommandInfo[], sequence: number);

  /**
   * Reads the list from its wire form. Unknown fields are ignored.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The list.
   * @throws JsonException synchronously when `commands` or `sequence` is
   * missing or invalid, or an entry is invalid; its path names the field or
   * the entry.
   *
   * @example
   * ```ts
   * import { CommandList } from "@noldova/desktop.protocol";
   *
   * export const list: CommandList = CommandList.fromJson({ commands: [{ name: "clock.tick", title: "Tick" }], sequence: 1 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): CommandList;

  /**
   * Returns the wire form.
   *
   * @returns The `commands` and `sequence` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { CommandList } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new CommandList([], 0).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A program the runtime runs for a module, as the window shows it. Its
 * arguments and environment are never part of it.
 */
export declare class ProgramStatus {
  /**
   * The module the program runs for.
   */
  public readonly moduleId: string;

  /**
   * The program's path.
   */
  public readonly program: string;

  /**
   * The program's process id, or on macOS and Linux, once the program has
   * exited, the id of the process group it led.
   */
  public readonly processId: number;

  /**
   * When the program started.
   */
  public readonly started: Date;

  /**
   * Whether the program has exited cleanly on macOS or Linux while the
   * process group it led still runs.
   */
  public readonly hasExited: boolean;

  /**
   * Creates the status.
   *
   * @param moduleId The module's id; not blank.
   * @param program The program's path; not blank.
   * @param processId The process id; a whole number from 1.
   * @param started When it started, copied; a valid date.
   * @param hasExited Whether only its process group still runs.
   * @throws ArgumentException synchronously when a value is invalid.
   *
   * @example
   * ```ts
   * import { ProgramStatus } from "@noldova/desktop.protocol";
   *
   * export const git: ProgramStatus = new ProgramStatus("git", "/usr/bin/git", 4_210, new Date("2026-10-06T08:00:00Z"), false);
   * ```
   */
  public constructor(moduleId: string, program: string, processId: number, started: Date, hasExited: boolean);

  /**
   * Reads the status from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The status.
   * @throws JsonException synchronously when a field is missing, invalid or
   * unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { ProgramStatus } from "@noldova/desktop.protocol";
   *
   * export const git: ProgramStatus = ProgramStatus.fromJson({ module: "git", program: "/usr/bin/git", processId: 4210, startedAt: "2026-10-06T08:00:00.000Z", hasExited: false });
   * ```
   */
  public static fromJson(value: unknown, path?: string): ProgramStatus;

  /**
   * Returns the wire form.
   *
   * @returns The `module`, `program`, `processId`, `startedAt` and
   * `hasExited` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { ProgramStatus } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new ProgramStatus("git", "/usr/bin/git", 4_210, new Date(), false).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The programs the runtime runs for its modules: the answer to
 * `desktop.programs` and the payload of `desktop.programsChanged`.
 */
export declare class ProgramStatusList {
  /**
   * The programs, in the order they started, those that have exited last.
   */
  public readonly programs: readonly ProgramStatus[];

  /**
   * The runtime's count of program changes when the list was taken; a list
   * with a greater sequence is newer.
   */
  public readonly sequence: number;

  /**
   * Creates the list.
   *
   * @param programs The programs, copied.
   * @param sequence The count of changes; a whole number from 0.
   * @throws ArgumentException synchronously when the sequence is not a whole
   * number from 0.
   *
   * @example
   * ```ts
   * import { ProgramStatusList } from "@noldova/desktop.protocol";
   *
   * export const list: ProgramStatusList = new ProgramStatusList([], 0);
   * ```
   */
  public constructor(programs: readonly ProgramStatus[], sequence: number);

  /**
   * Reads the list from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The list.
   * @throws JsonException synchronously when `programs` or `sequence` is
   * missing or invalid, a field is unknown, or an entry is invalid; its path
   * names the field or the entry.
   *
   * @example
   * ```ts
   * import { ProgramStatusList } from "@noldova/desktop.protocol";
   *
   * export const list: ProgramStatusList = ProgramStatusList.fromJson({ programs: [], sequence: 3 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): ProgramStatusList;

  /**
   * Returns the wire form.
   *
   * @returns The `programs` and `sequence` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { ProgramStatusList } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new ProgramStatusList([], 0).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A request to run a runtime command: the payload of `desktop.runCommand`.
 */
export declare class CommandRun {
  /**
   * The command's name.
   */
  public readonly name: QualifiedName;

  /**
   * The command's arguments; `null` when it takes none.
   */
  public readonly commandArguments: JsonValue;

  /**
   * Creates the request.
   *
   * @param name The command's name.
   * @param commandArguments The arguments.
   *
   * @example
   * ```ts
   * import { CommandRun, QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const run: CommandRun = new CommandRun(QualifiedName.parse("clock.tick"), null);
   * ```
   */
  public constructor(name: QualifiedName, commandArguments: JsonValue);

  /**
   * Reads the request from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The request.
   * @throws JsonException synchronously when `name` or `arguments` is
   * missing or invalid, or a field is unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { CommandRun } from "@noldova/desktop.protocol";
   *
   * export const run: CommandRun = CommandRun.fromJson({ name: "clock.tick", arguments: { by: 2 } });
   * ```
   */
  public static fromJson(value: unknown, path?: string): CommandRun;

  /**
   * Returns the wire form.
   *
   * @returns The `name` and `arguments` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { CommandRun, QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new CommandRun(QualifiedName.parse("clock.tick"), null).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * An action a notification offers: a button that runs a command.
 */
export declare class NotificationAction {
  /**
   * The button's text.
   */
  public readonly title: string;

  /**
   * The command the button runs, with its arguments.
   */
  public readonly command: CommandRun;

  /**
   * Creates the action.
   *
   * @param title The button's text.
   * @param command The command and its arguments.
   * @throws ArgumentException synchronously when `title` is blank.
   *
   * @example
   * ```ts
   * import { CommandRun, NotificationAction, QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const action: NotificationAction = new NotificationAction("Show", new CommandRun(QualifiedName.parse("clock.tick"), null));
   * ```
   */
  public constructor(title: string, command: CommandRun);

  /**
   * Reads the action from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The action.
   * @throws JsonException synchronously when `title` or `command` is missing or invalid, or a field is unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { NotificationAction } from "@noldova/desktop.protocol";
   *
   * export const action: NotificationAction = NotificationAction.fromJson({ title: "Show", command: { name: "clock.tick", arguments: null } });
   * ```
   */
  public static fromJson(value: unknown, path?: string): NotificationAction;

  /**
   * Returns the wire form.
   *
   * @returns The `title` and `command` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { CommandRun, NotificationAction, QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new NotificationAction("Show", new CommandRun(QualifiedName.parse("clock.tick"), null)).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * What a module posts as a notification: the payload of `desktop.postNotification`, and of an update.
 */
export declare class NotificationPost {
  /**
   * The most actions a notification offers: 2.
   */
  public static readonly maximumActions: number;

  /**
   * The progress of work whose share done is unknown.
   */
  public static readonly indeterminate: "indeterminate";

  /**
   * The notification's kind, one its module declares in `contributes.notifications`.
   */
  public readonly kind: QualifiedName;

  /**
   * The key that identifies it within its kind; posting the same kind and key again replaces it. `null` when it has none.
   */
  public readonly key: string | null;

  /**
   * The title.
   */
  public readonly title: string;

  /**
   * The text below the title; `null` when it has none.
   */
  public readonly text: string | null;

  /**
   * How serious it is.
   */
  public readonly severity: NotificationSeverity;

  /**
   * The command that opening the notification runs; `null` when opening it does nothing.
   */
  public readonly open: CommandRun | null;

  /**
   * Its actions, at most {@link NotificationPost.maximumActions}.
   */
  public readonly actions: readonly NotificationAction[];

  /**
   * The progress of the work it reports: a share from 0 to 1, {@link NotificationPost.indeterminate}, or `null` when it reports none.
   */
  public readonly progress: number | typeof NotificationPost.indeterminate | null;

  /**
   * Creates the post.
   *
   * @param kind The kind.
   * @param key The key within the kind, or `null`.
   * @param title The title.
   * @param text The text, or `null`.
   * @param severity The severity.
   * @param open The command opening it runs, or `null`.
   * @param actions The actions.
   * @param progress The progress, or `null`.
   * @throws ArgumentException synchronously when the key, the title or the text is blank, there are more than two actions, or the progress is a number outside 0 to 1.
   *
   * @example
   * ```ts
   * import { NotificationPost, NotificationSeverity, QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const post: NotificationPost = new NotificationPost(
   *   QualifiedName.parse("clock.alarm"), null, "Alarm", "It is time.", NotificationSeverity.Info, null, [], null);
   * ```
   */
  public constructor(
    kind: QualifiedName,
    key: string | null,
    title: string,
    text: string | null,
    severity: NotificationSeverity,
    open: CommandRun | null,
    actions: readonly NotificationAction[],
    progress: number | typeof NotificationPost.indeterminate | null);

  /**
   * Reads the post from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The post.
   * @throws JsonException synchronously when a field is missing, invalid or unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { NotificationPost } from "@noldova/desktop.protocol";
   *
   * export const post: NotificationPost = NotificationPost.fromJson({ kind: "clock.alarm", title: "Alarm", severity: "Info", actions: [], progress: 0.5 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): NotificationPost;

  /**
   * Returns the wire form.
   *
   * @returns The `kind`, `title`, `severity` and `actions` fields, and `key`, `text`, `open` and `progress` when set.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { NotificationPost, NotificationSeverity, QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new NotificationPost(QualifiedName.parse("clock.alarm"), null, "Alarm", null, NotificationSeverity.Info, null, [], null).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A notification the runtime holds: what its module posted, with its id, time and whether it was read.
 */
export declare class Notification {
  /**
   * The id the runtime gave it: an opaque string that no other notification has, in this run of the runtime or any other.
   */
  public readonly id: string;

  /**
   * Its place in the order the runtime received posts, from 1: each post and re-post takes the next number, and an update
   * keeps it.
   */
  public readonly sequence: number;

  /**
   * What its module posted, as last updated.
   */
  public readonly post: NotificationPost;

  /**
   * When it was first posted, as an ISO 8601 date and time.
   */
  public readonly postedAt: string;

  /**
   * Whether the person has seen it in the notifications list.
   */
  public readonly isRead: boolean;

  /**
   * The key of the window that posted it last, which stays the same across restarts, such as `main`; `null` when no window
   * did, as for one a runtime part posted.
   */
  public readonly windowKey: string | null;

  /**
   * Creates the notification.
   *
   * @param id The id.
   * @param sequence Its place in the order of posts.
   * @param post What was posted.
   * @param postedAt When it was posted.
   * @param isRead Whether it was read.
   * @param windowKey The key of the window that posted it, not blank and at most 64 characters; `null` by default.
   * @throws ArgumentException synchronously when the id or the window's key is blank, that key is over 64 characters, the sequence is not a
   * whole number from 1 or the time is not a date and time.
   *
   * @example
   * ```ts
   * import { Notification, NotificationPost } from "@noldova/desktop.protocol";
   *
   * export function hold(id: string, post: NotificationPost): Notification {
   *   return new Notification(id, 1, post, new Date().toISOString(), false);
   * }
   * ```
   */
  public constructor(id: string, sequence: number, post: NotificationPost, postedAt: string, isRead: boolean, windowKey?: string | null);

  /**
   * Reads the notification from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The notification.
   * @throws JsonException synchronously when a field is missing, invalid or unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { Notification } from "@noldova/desktop.protocol";
   *
   * export const notification: Notification = Notification.fromJson({
   *   id: "5f0c3a1e-2b7d-4c9e-8a61-0d4f2e7b9c13", sequence: 1, post: { kind: "clock.alarm", title: "Alarm", severity: "Info", actions: [] }, postedAt: "2026-10-03T08:00:00.000Z", isRead: false
   * });
   * ```
   */
  public static fromJson(value: unknown, path?: string): Notification;

  /**
   * Returns the wire form.
   *
   * @returns The `id`, `sequence`, `post`, `postedAt` and `isRead` fields, and `windowKey` when a window posted it.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import type { Notification } from "@noldova/desktop.protocol";
   *
   * export function write(notification: Notification): JsonObject {
   *   return notification.toJson();
   * }
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The runtime's notifications, newest first, as the runtime holds them; `NotificationState` and `NotificationBroadcast` carry
 * them on the wire.
 */
export declare class NotificationList {
  /**
   * The notifications, newest first.
   */
  public readonly notifications: readonly Notification[];

  /**
   * Creates the list.
   *
   * @param notifications The notifications, newest first.
   *
   * @example
   * ```ts
   * import { NotificationList } from "@noldova/desktop.protocol";
   *
   * export const list: NotificationList = new NotificationList([]);
   * ```
   */
  public constructor(notifications: readonly Notification[]);

  /**
   * Reads the list from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The list.
   * @throws JsonException synchronously when `notifications` is missing or invalid, or a field is unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { NotificationList } from "@noldova/desktop.protocol";
   *
   * export const list: NotificationList = NotificationList.fromJson({ notifications: [] });
   * ```
   */
  public static fromJson(value: unknown, path?: string): NotificationList;

  /**
   * Returns the wire form.
   *
   * @returns The `notifications` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { NotificationList } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new NotificationList([]).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A notification named by its id, and which post of it: the answer of `desktop.postNotification` and the payload of
 * `desktop.dismissNotification`.
 */
export declare class NotificationReference {
  /**
   * The notification's id.
   */
  public readonly id: string;

  /**
   * The sequence of the post it means, which a later post of the same kind and key doesn't have; `null` for whichever post
   * the notification shows.
   */
  public readonly sequence: number | null;

  /**
   * Creates the reference.
   *
   * @param id The notification's id.
   * @param sequence The sequence of the post it means; `null` by default, for whichever post the notification shows.
   * @throws ArgumentException synchronously when the id is blank or the sequence isn't a whole number from 1.
   *
   * @example
   * ```ts
   * import { NotificationReference } from "@noldova/desktop.protocol";
   *
   * export const reference: NotificationReference = new NotificationReference("5f0c3a1e-2b7d-4c9e-8a61-0d4f2e7b9c13", 4);
   * ```
   */
  public constructor(id: string, sequence?: number | null);

  /**
   * Reads the reference from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The reference.
   * @throws JsonException synchronously when `id` is missing or invalid, or a field is unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { NotificationReference } from "@noldova/desktop.protocol";
   *
   * export const reference: NotificationReference = NotificationReference.fromJson({ id: "5f0c3a1e-2b7d-4c9e-8a61-0d4f2e7b9c13" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): NotificationReference;

  /**
   * Returns the wire form.
   *
   * @returns The `id` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { NotificationReference } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new NotificationReference("5f0c3a1e-2b7d-4c9e-8a61-0d4f2e7b9c13").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A device's question for the runtime's notifications: the payload of `desktop.notifications`, which the main process sends for its
 * window, adding its own device.
 */
export declare class NotificationsQuery {
  /**
   * The device whose Do not disturb the answer reports.
   */
  public readonly device: string;

  /**
   * Creates the query.
   *
   * @param device The device's id.
   * @throws ArgumentException synchronously when the device is blank.
   *
   * @example
   * ```ts
   * import { NotificationsQuery } from "@noldova/desktop.protocol";
   *
   * export const query: NotificationsQuery = new NotificationsQuery("laptop");
   * ```
   */
  public constructor(device: string);

  /**
   * Reads the query from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The query.
   * @throws JsonException synchronously when `device` is missing or invalid, or a field is unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { NotificationsQuery } from "@noldova/desktop.protocol";
   *
   * export const query: NotificationsQuery = NotificationsQuery.fromJson({ device: "laptop" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): NotificationsQuery;

  /**
   * Returns the wire form.
   *
   * @returns The `device` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { NotificationsQuery } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new NotificationsQuery("laptop").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The notifications as one device sees them: the answer of `desktop.notifications`, and what the main process forwards to its window
 * for each `desktop.notifications` event.
 */
export declare class NotificationState {
  /**
   * The notifications, newest first.
   */
  public readonly notifications: readonly Notification[];

  /**
   * Whether Do not disturb is on for the device.
   */
  public readonly isDoNotDisturb: boolean;

  /**
   * The modules whose notifications are muted: they stay in the list but show no toast or operating system notification
   * and count as read.
   */
  public readonly mutedModules: readonly string[];

  /**
   * The sequence of the runtime's latest post, or 0 before any; a later notification has a higher sequence.
   */
  public readonly sequence: number;

  /**
   * Creates the state.
   *
   * @param notifications The notifications, newest first.
   * @param isDoNotDisturb Whether Do not disturb is on for the device.
   * @param mutedModules The modules whose notifications are muted.
   * @param sequence The sequence of the latest post.
   * @throws ArgumentException synchronously when a muted module is blank or the sequence is not a whole number from 0.
   *
   * @example
   * ```ts
   * import { NotificationState } from "@noldova/desktop.protocol";
   *
   * export const state: NotificationState = new NotificationState([], false, ["clock"], 0);
   * ```
   */
  public constructor(notifications: readonly Notification[], isDoNotDisturb: boolean, mutedModules: readonly string[], sequence: number);

  /**
   * Reads the state from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The state.
   * @throws JsonException synchronously when a field is missing, invalid or unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { NotificationState } from "@noldova/desktop.protocol";
   *
   * export const state: NotificationState = NotificationState.fromJson({ notifications: [], isDoNotDisturb: true, mutedModules: [], sequence: 4 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): NotificationState;

  /**
   * Returns the wire form.
   *
   * @returns The `notifications`, `isDoNotDisturb`, `mutedModules` and `sequence` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { NotificationState } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new NotificationState([], false, [], 0).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The payload of the `desktop.notifications` event: the notifications and the devices with Do not disturb on. The main process
 * forwards it to its window as the state for its own device.
 */
export declare class NotificationBroadcast {
  /**
   * The notifications, newest first.
   */
  public readonly notifications: readonly Notification[];

  /**
   * The devices with Do not disturb on.
   */
  public readonly quietDevices: readonly string[];

  /**
   * The modules whose notifications are muted.
   */
  public readonly mutedModules: readonly string[];

  /**
   * The sequence of the runtime's latest post, or 0 before any.
   */
  public readonly sequence: number;

  /**
   * Creates the broadcast.
   *
   * @param notifications The notifications, newest first.
   * @param quietDevices The devices with Do not disturb on.
   * @param mutedModules The modules whose notifications are muted.
   * @param sequence The sequence of the latest post.
   * @throws ArgumentException synchronously when a device or a muted module is blank or the sequence is not a whole number
   * from 0.
   *
   * @example
   * ```ts
   * import { NotificationBroadcast } from "@noldova/desktop.protocol";
   *
   * export const broadcast: NotificationBroadcast = new NotificationBroadcast([], ["laptop"], ["clock"], 0);
   * ```
   */
  public constructor(notifications: readonly Notification[], quietDevices: readonly string[], mutedModules: readonly string[], sequence: number);

  /**
   * Reads the broadcast from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The broadcast.
   * @throws JsonException synchronously when a field is missing, invalid or unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { NotificationBroadcast } from "@noldova/desktop.protocol";
   *
   * export const broadcast: NotificationBroadcast = NotificationBroadcast.fromJson({ notifications: [], quietDevices: [], mutedModules: [], sequence: 0 });
   * ```
   */
  public static fromJson(value: unknown, path?: string): NotificationBroadcast;

  /**
   * Returns the state one device sees.
   *
   * @param device The device's id.
   * @returns The notifications, the muted modules and the sequence, with Do not disturb on when the device is among the
   * quiet ones.
   *
   * @example
   * ```ts
   * import { NotificationBroadcast, type NotificationState } from "@noldova/desktop.protocol";
   *
   * export const state: NotificationState = new NotificationBroadcast([], ["laptop"], [], 0).stateFor("laptop");
   * ```
   */
  public stateFor(device: string): NotificationState;

  /**
   * Returns the wire form.
   *
   * @returns The `notifications`, `quietDevices`, `mutedModules` and `sequence` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { NotificationBroadcast } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new NotificationBroadcast([], [], [], 0).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A device's question for the commands it ran recently: the payload of `desktop.recentCommands`, which the main process sends for
 * its window, adding its own device.
 */
export declare class RecentCommandsQuery {
  /**
   * The device whose recent commands the answer lists.
   */
  public readonly device: string;

  /**
   * Creates the query.
   *
   * @param device The device's id.
   * @throws ArgumentException synchronously when the device is blank.
   *
   * @example
   * ```ts
   * import { RecentCommandsQuery } from "@noldova/desktop.protocol";
   *
   * export const query: RecentCommandsQuery = new RecentCommandsQuery("laptop");
   * ```
   */
  public constructor(device: string);

  /**
   * Reads the query from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The query.
   * @throws JsonException synchronously when `device` is missing or invalid, or a field is unknown; its path names the field.
   *
   * @example
   * ```ts
   * import { RecentCommandsQuery } from "@noldova/desktop.protocol";
   *
   * export const query: RecentCommandsQuery = RecentCommandsQuery.fromJson({ device: "laptop" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): RecentCommandsQuery;

  /**
   * Returns the wire form.
   *
   * @returns The `device` field.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { RecentCommandsQuery } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new RecentCommandsQuery("laptop").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A command a device ran from command search: the payload of `desktop.recordCommand`, which the main process sends for its window,
 * adding its own device.
 */
export declare class RecentCommandUse {
  /**
   * The device that ran the command.
   */
  public readonly device: string;

  /**
   * The command's id, as command search names it.
   */
  public readonly id: string;

  /**
   * Creates the use.
   *
   * @param device The device's id.
   * @param id The command's id.
   * @throws ArgumentException synchronously when the device or the id is blank.
   *
   * @example
   * ```ts
   * import { RecentCommandUse } from "@noldova/desktop.protocol";
   *
   * export const use: RecentCommandUse = new RecentCommandUse("laptop", "desktop.openSettings");
   * ```
   */
  public constructor(device: string, id: string);

  /**
   * Reads the use from its wire form, which accepts no unknown fields.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The use.
   * @throws JsonException synchronously when `device` or `id` is missing or invalid, or a field is unknown; its path names
   * the field.
   *
   * @example
   * ```ts
   * import { RecentCommandUse } from "@noldova/desktop.protocol";
   *
   * export const use: RecentCommandUse = RecentCommandUse.fromJson({ device: "laptop", id: "desktop.openSettings" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): RecentCommandUse;

  /**
   * Returns the wire form.
   *
   * @returns The `device` and `id` fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { RecentCommandUse } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new RecentCommandUse("laptop", "desktop.openSettings").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The commands a device ran recently from command search, newest first: the answer of `desktop.recentCommands` and the
 * payload of the `desktop.recentCommandsChanged` event. The event names the device; the main process forwards it only to that
 * device's windows, without the device.
 */
export declare class RecentCommands {
  /**
   * The commands' ids, newest first, each once.
   */
  public readonly ids: readonly string[];

  /**
   * The device that ran the commands, or `null` when the list is already that device's.
   */
  public readonly device: string | null;

  /**
   * Creates the list.
   *
   * @param ids The commands' ids, newest first.
   * @param device The device's id, or `null`; `null` by default.
   * @throws ArgumentException synchronously when an id or the device is blank, or an id is listed twice.
   *
   * @example
   * ```ts
   * import { RecentCommands } from "@noldova/desktop.protocol";
   *
   * export const recent: RecentCommands = new RecentCommands(["desktop.openSettings", "clock.show"], "laptop");
   * ```
   */
  public constructor(ids: readonly string[], device?: string | null);

  /**
   * Reads the list from its wire form, which accepts no unknown fields; `device` may be left out.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The list.
   * @throws JsonException synchronously when `ids` is missing, a field is invalid or unknown, or an id is listed twice; its
   * path names the field.
   *
   * @example
   * ```ts
   * import { RecentCommands } from "@noldova/desktop.protocol";
   *
   * export const recent: RecentCommands = RecentCommands.fromJson({ ids: ["clock.show"], device: "laptop" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): RecentCommands;

  /**
   * Returns the wire form.
   *
   * @returns The `ids` field, and `device` when there is one.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { RecentCommands } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new RecentCommands(["clock.show"]).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A message of the local protocol. Its wire form is a JSON object whose
 * `kind` field names the message kind. Fields a message does not know are
 * ignored when it is read, except in a handshake, which carries the
 * capability token and accepts no unknown fields.
 */
export declare abstract class WireMessage {
  /**
   * The message's kind.
   */
  public abstract readonly kind: WireMessageKind;

  /**
   * Returns the wire form.
   *
   * @returns The `kind` field followed by the message's own fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { Cancel } from "@noldova/desktop.protocol";
   *
   * export const json: JsonObject = new Cancel("r1").toJson();
   * ```
   */
  public toJson(): JsonObject;

  /**
   * Returns the wire form as JSON text, without line breaks.
   *
   * @returns The JSON text.
   *
   * @example
   * ```ts
   * import { Cancel } from "@noldova/desktop.protocol";
   *
   * export const text: string = new Cancel("r1").toText();
   * ```
   */
  public toText(): string;

  /**
   * Returns the message's own fields, without `kind`.
   *
   * @returns The fields.
   *
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { WireMessage, WireMessageKind } from "@noldova/desktop.protocol";
   *
   * export class Notice extends WireMessage {
   *   public readonly kind: WireMessageKind = WireMessageKind.Event;
   *
   *   protected toJsonFields(): JsonObject {
   *     return { name: "desktop.notice", payload: null };
   *   }
   * }
   * ```
   */
  protected abstract toJsonFields(): JsonObject;
}

/**
 * The first message a client sends on a connection. The runtime answers it
 * with a response carrying the same id: its own identity on success, or a
 * failure such as `UnsupportedVersion`, `BuildMismatch` or `Unauthorized`.
 */
export declare class Handshake extends WireMessage {
  /**
   * Always `Handshake`.
   */
  public override readonly kind: WireMessageKind;

  /**
   * The id the response carries.
   */
  public readonly id: string;

  /**
   * The client's build identity.
   */
  public readonly identity: BuildIdentity;

  /**
   * The runtime's capability token, read from its discovery metadata.
   */
  public readonly token: string;

  /**
   * The kind of client, such as `mainProcess` or `cli`.
   */
  public readonly client: string;

  /**
   * Creates the handshake.
   *
   * @param id The id the response carries; not whitespace only, and at most
   * 256 characters.
   * @param identity The client's build identity.
   * @param token The capability token; not whitespace only.
   * @param client The kind of client; not whitespace only.
   * @throws ArgumentException synchronously when the id, token or client is
   * empty or whitespace only.
   * @throws ArgumentOutOfRangeException synchronously when the id is longer
   * than 256 characters.
   *
   * @example
   * ```ts
   * import { BuildIdentity, Handshake } from "@noldova/desktop.protocol";
   *
   * export function greet(identity: BuildIdentity, token: string): Handshake {
   *   return new Handshake("h1", identity, token, "cli");
   * }
   * ```
   */
  public constructor(id: string, identity: BuildIdentity, token: string, client: string);

  /**
   * Reads a handshake from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The handshake.
   * @throws JsonException synchronously when a field is unknown, missing, has
   * the wrong type or breaks the constructor's rules, in the handshake or its
   * identity; its path names the field.
   *
   * @example
   * ```ts
   * import { Handshake } from "@noldova/desktop.protocol";
   *
   * export function readHandshake(value: unknown): Handshake {
   *   return Handshake.fromJson(value);
   * }
   * ```
   */
  public static fromJson(value: unknown, path?: string): Handshake;

  /**
   * Returns the handshake's own fields.
   *
   * @returns The `id`, `identity`, `token` and `client` fields.
   *
   * @example
   * ```ts
   * import { BuildIdentity, Handshake } from "@noldova/desktop.protocol";
   *
   * export const text: string = new Handshake("h1", new BuildIdentity("0.0.1", 1, "9f2c41"), "token", "mainProcess").toText();
   * ```
   */
  protected override toJsonFields(): JsonObject;
}

/**
 * A call of a method. The runtime answers it with exactly one response with
 * the same id, unless the connection closes first.
 */
export declare class Request extends WireMessage {
  /**
   * Always `Request`.
   */
  public override readonly kind: WireMessageKind;

  /**
   * The id that correlates the response; unique among the connection's
   * unanswered requests.
   */
  public readonly id: string;

  /**
   * The method's name.
   */
  public readonly method: QualifiedName;

  /**
   * The method's arguments, as the method's owner defines them.
   */
  public readonly payload: JsonValue;

  /**
   * How long the runtime may take before it answers with
   * `DeadlineExceeded`, in milliseconds; absent when the request has no
   * time limit.
   */
  public readonly timeoutMilliseconds: number | undefined;

  /**
   * The window the main process sent the request for, by the id a reload
   * keeps; absent when no window sent it, such as for the command line.
   */
  public readonly window: number | undefined;

  /**
   * The page the window had loaded when it sent the request, by the number
   * its main process gives each page the window loads, which a reload
   * changes; absent when no window sent the request.
   */
  public readonly page: number | undefined;

  /**
   * The key of the window the request was sent for, which stays the same
   * across restarts, such as `main`; absent when no window sent the request.
   */
  public readonly windowKey: string | undefined;

  /**
   * Creates the request.
   *
   * @param id The correlation id; not whitespace only, and at most 256
   * characters.
   * @param method The method's name.
   * @param payload The method's arguments.
   * @param timeoutMilliseconds The time limit in milliseconds, a positive
   * integer; omit it for no time limit.
   * @param window The window the request is sent for, a positive integer;
   * omit it when no window sends it.
   * @param page The page of that window that sent it, a positive integer;
   * omit it when no window sends it.
   * @param windowKey The key of that window, which stays the same across
   * restarts, not blank and at most 64 characters; omit it when no window
   * sends it.
   * @throws ArgumentException synchronously when the id is empty or
   * whitespace only.
   * @throws ArgumentOutOfRangeException synchronously when the id is longer
   * than 256 characters, the time limit, the window or the page is not a
   * positive integer, the window key is blank or longer than 64 characters,
   * or a page or a window key is given without a window.
   *
   * @example
   * ```ts
   * import { QualifiedName, Request } from "@noldova/desktop.protocol";
   *
   * export const capture: Request = new Request("r7", QualifiedName.parse("notes.capture"), { folder: "f1" }, 30_000);
   * ```
   */
  public constructor(id: string, method: QualifiedName, payload: JsonValue, timeoutMilliseconds?: number, window?: number, page?: number, windowKey?: string);

  /**
   * Reads a request from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The request.
   * @throws JsonException synchronously when a field is missing, has the
   * wrong type or breaks the constructor's or the name's rules; its path
   * names the field.
   *
   * @example
   * ```ts
   * import { Request } from "@noldova/desktop.protocol";
   *
   * export const request: Request = Request.fromJson({ id: "r7", method: "notes.capture", payload: null });
   * ```
   */
  public static fromJson(value: unknown, path?: string): Request;

  /**
   * Returns the request's own fields.
   *
   * @returns The `id`, `method` and `payload` fields, `timeoutMilliseconds`
   * when the request has a time limit, and `window` when a window sent it.
   *
   * @example
   * ```ts
   * import { QualifiedName, Request } from "@noldova/desktop.protocol";
   *
   * export const text: string = new Request("r7", QualifiedName.parse("desktop.ping"), null).toText();
   * ```
   */
  protected override toJsonFields(): JsonObject;
}

/**
 * The answer to a handshake or a request: a payload on success or a failure.
 */
export declare class Response extends WireMessage {
  /**
   * Always `Response`.
   */
  public override readonly kind: WireMessageKind;

  /**
   * The id of the handshake or request it answers, or `null` when the
   * failed message could not be read far enough to find its id.
   */
  public readonly id: string | null;

  /**
   * The result on success, which may be `null`; absent on failure.
   */
  public readonly payload: JsonValue | undefined;

  /**
   * Why the call failed; absent on success.
   */
  public readonly failure: Failure | undefined;

  /**
   * True when the response carries a failure.
   */
  public get hasFailed(): boolean;

  private constructor();

  /**
   * Creates a successful response.
   *
   * @param id The id of the message it answers; not whitespace only.
   * @param payload The result.
   * @returns The response.
   * @throws ArgumentException synchronously when the id is empty or
   * whitespace only.
   *
   * @example
   * ```ts
   * import { Response } from "@noldova/desktop.protocol";
   *
   * export const response: Response = Response.success("r7", { captured: true });
   * ```
   */
  public static success(id: string, payload: JsonValue): Response;

  /**
   * Creates a failed response.
   *
   * @param id The id of the message it answers, not whitespace only, or
   * `null` when it is unknown.
   * @param failure Why the call failed.
   * @returns The response.
   * @throws ArgumentException synchronously when the id is empty or
   * whitespace only.
   *
   * @example
   * ```ts
   * import { Failure, FailureCode, Response } from "@noldova/desktop.protocol";
   *
   * export const response: Response = Response.failure("r7", new Failure(FailureCode.UnknownMethod, "No part registered notes.capture."));
   * ```
   */
  public static failure(id: string | null, failure: Failure): Response;

  /**
   * Reads a response from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The response.
   * @throws JsonException synchronously when it carries neither or both of
   * `payload` and `failure`, or when a field is missing, has the wrong type
   * or breaks the rules; its path names the field.
   *
   * @example
   * ```ts
   * import { Response } from "@noldova/desktop.protocol";
   *
   * export function isSuccessful(value: unknown): boolean {
   *   return !Response.fromJson(value).hasFailed;
   * }
   * ```
   */
  public static fromJson(value: unknown, path?: string): Response;

  /**
   * Returns the response's own fields.
   *
   * @returns The `id` field and either `payload` or `failure`.
   *
   * @example
   * ```ts
   * import { Response } from "@noldova/desktop.protocol";
   *
   * export const text: string = Response.success("r7", null).toText();
   * ```
   */
  protected override toJsonFields(): JsonObject;
}

/**
 * A notification to connected clients. Clients reconcile events with the
 * state they load, because a reconnecting client can miss some.
 */
export declare class Event extends WireMessage {
  /**
   * Always `Event`.
   */
  public override readonly kind: WireMessageKind;

  /**
   * The event's name.
   */
  public readonly name: QualifiedName;

  /**
   * The event's data, as the event's owner defines it.
   */
  public readonly payload: JsonValue;

  /**
   * The one window of the receiving main process the event is for; absent
   * when the event is for every window of every connection it reaches.
   */
  public readonly window: number | undefined;

  /**
   * Creates the event.
   *
   * @param name The event's name.
   * @param payload The event's data.
   * @param window The one window the event is for, a positive integer; omit
   * it for every window.
   * @throws ArgumentOutOfRangeException synchronously when the window is not
   * a positive integer.
   *
   * @example
   * ```ts
   * import { Event, QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const changed: Event = new Event(QualifiedName.parse("notes.captured"), { folder: "f1" });
   * ```
   */
  public constructor(name: QualifiedName, payload: JsonValue, window?: number);

  /**
   * Reads an event from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The event.
   * @throws JsonException synchronously when a field is missing, has the
   * wrong type or the name breaks its rules; its path names the field.
   *
   * @example
   * ```ts
   * import { Event } from "@noldova/desktop.protocol";
   *
   * export const event: Event = Event.fromJson({ name: "notes.captured", payload: null });
   * ```
   */
  public static fromJson(value: unknown, path?: string): Event;

  /**
   * Returns the event's own fields.
   *
   * @returns The `name` and `payload` fields, and `window` when the event is
   * for one window.
   *
   * @example
   * ```ts
   * import { Event, QualifiedName } from "@noldova/desktop.protocol";
   *
   * export const text: string = new Event(QualifiedName.parse("desktop.changed"), null).toText();
   * ```
   */
  protected override toJsonFields(): JsonObject;
}

/**
 * Asks the runtime to stop an unanswered request. The runtime stops the
 * work it owns and answers the request with `Cancelled`; a request that has
 * already been answered is not affected.
 */
export declare class Cancel extends WireMessage {
  /**
   * Always `Cancel`.
   */
  public override readonly kind: WireMessageKind;

  /**
   * The id of the request to stop.
   */
  public readonly id: string;

  /**
   * Creates the cancellation.
   *
   * @param id The id of the request to stop; not whitespace only.
   * @throws ArgumentException synchronously when the id is empty or
   * whitespace only.
   *
   * @example
   * ```ts
   * import { Cancel } from "@noldova/desktop.protocol";
   *
   * export const cancel: Cancel = new Cancel("r7");
   * ```
   */
  public constructor(id: string);

  /**
   * Reads a cancellation from its wire form.
   *
   * @param value The untrusted value.
   * @param path The path a failure reports; `$` by default.
   * @returns The cancellation.
   * @throws JsonException synchronously when the id is missing, not a string
   * or blank.
   *
   * @example
   * ```ts
   * import { Cancel } from "@noldova/desktop.protocol";
   *
   * export const cancel: Cancel = Cancel.fromJson({ id: "r7" });
   * ```
   */
  public static fromJson(value: unknown, path?: string): Cancel;

  /**
   * Returns the cancellation's own fields.
   *
   * @returns The `id` field.
   *
   * @example
   * ```ts
   * import { Cancel } from "@noldova/desktop.protocol";
   *
   * export const text: string = new Cancel("r7").toText();
   * ```
   */
  protected override toJsonFields(): JsonObject;
}

/**
 * Creates models from wire forms. A model's constructor reports a broken rule
 * as an `ArgumentException` naming the parameter; read from the wire, the
 * same failure becomes a `JsonException` whose path names the field. Message
 * models of modules use it in their `fromJson` too.
 */
export declare class WireContract {
  /**
   * Rejects fields a security-sensitive message does not define.
   *
   * @param reader The reader of the message's object.
   * @param fields Every field the message defines, including `kind` when it
   * is a whole message.
   * @throws JsonException synchronously when the object has another field;
   * its path names the first such field.
   *
   * @example
   * ```ts
   * import { JsonReader } from "@noldova/context.json";
   * import { WireContract } from "@noldova/desktop.protocol";
   *
   * export function readStrict(value: unknown): JsonReader {
   *   const reader = JsonReader.fromValue(value);
   *   WireContract.requireKnownFields(reader, ["name"]);
   *   return reader;
   * }
   * ```
   */
  public static requireKnownFields(reader: JsonReader, fields: readonly string[]): void;

  /**
   * Runs a model's factory and translates its argument failures.
   *
   * @param reader The reader of the object the model is read from; its path
   * prefixes a failure's field.
   * @param factory Creates the model; it is called once, synchronously.
   * @returns The model the factory created.
   * @throws JsonException synchronously when the factory throws an
   * `ArgumentException`: its path is the reader's path followed by the
   * exception's parameter name, or the reader's path alone when it has
   * none, and the exception is its cause. Any other failure propagates
   * unchanged.
   *
   * @example
   * ```ts
   * import { JsonReader } from "@noldova/context.json";
   * import { QualifiedName, WireContract } from "@noldova/desktop.protocol";
   *
   * export function readName(value: unknown): QualifiedName {
   *   const reader = JsonReader.fromValue(value);
   *   return WireContract.create(reader, () => QualifiedName.parse(reader.readString("name"), "name"));
   * }
   * ```
   */
  public static create<T>(reader: JsonReader, factory: () => T): T;
}

/**
 * Decides which links Noldova Desktop Sample opens, in the system's own application or in a module's in-app browser: well-formed http,
 * https and mailto links without credentials, at most 32768 characters long.
 */
export declare class LinkPolicy {
  /**
   * Finds the link to open for a URL a window asked to open.
   *
   * @param url The URL as the window sent it; any value.
   * @returns The link in its normalized form, or `null` for any other value, scheme or a URL that does not parse.
   * @example
   * ```ts
   * import { LinkPolicy } from "@noldova/desktop.protocol";
   *
   * export const link: string | null = LinkPolicy.findAllowed("https://example.com/docs");
   * ```
   */
  public static findAllowed(url: unknown): string | null;
}

/**
 * Reads messages from their JSON text.
 */
export declare class WireDecoder {
  /**
   * Reads one message.
   *
   * @param text One frame's JSON text.
   * @returns The message, as the class its `kind` names.
   * @throws JsonException synchronously when the text is not JSON, not an
   * object, has an unknown kind or is not a valid message of its kind; its
   * path names the field.
   *
   * @example
   * ```ts
   * import { WireDecoder, type WireMessage } from "@noldova/desktop.protocol";
   *
   * export function decodeAll(frames: readonly string[]): readonly WireMessage[] {
   *   const decoder = new WireDecoder();
   *   return frames.map(t => decoder.decode(t));
   * }
   * ```
   */
  public decode(text: string): WireMessage;
}

/**
 * Splits a connection's text into frames: one message per line. Text after
 * the last line break is kept until the rest of its frame arrives. After it
 * throws, the reader must not be used again and the connection closes.
 *
 * The reader works on text: the transport decodes UTF-8 and sets its own
 * limit in bytes. The frame limit here counts characters, which are UTF-16
 * code units.
 */
export declare class FrameReader {
  /**
   * Creates the reader.
   *
   * @param maximumFrameLength The longest frame accepted, in characters; a
   * positive integer, 16 MiB by default.
   * @throws ArgumentOutOfRangeException synchronously when the maximum is not
   * a positive integer.
   *
   * @example
   * ```ts
   * import { FrameReader } from "@noldova/desktop.protocol";
   *
   * export const reader: FrameReader = new FrameReader(1024 * 1024);
   * ```
   */
  public constructor(maximumFrameLength?: number);

  /**
   * Reads the frames a chunk completes.
   *
   * @param chunk The next text received, decoded by the transport.
   * @returns The complete frames, in order, without their line breaks;
   * blank lines are skipped.
   * @throws ProtocolException synchronously with `FrameTooLarge` when a
   * frame, complete or not, exceeds the maximum length.
   *
   * @example
   * ```ts
   * import { FrameReader } from "@noldova/desktop.protocol";
   *
   * export const frames: string[] = new FrameReader().read("{\"kind\":\"Cancel\",\"id\":\"r1\"}\n{\"kind\"");
   * ```
   */
  public read(chunk: string): string[];
}

/**
 * Turns messages into frames. The frame limit counts characters, which are
 * UTF-16 code units; the transport encodes the text as UTF-8.
 */
export declare class FrameWriter {
  /**
   * Creates the writer.
   *
   * @param maximumFrameLength The longest frame written, in characters; a
   * positive integer, 16 MiB by default.
   * @throws ArgumentOutOfRangeException synchronously when the maximum is not
   * a positive integer.
   *
   * @example
   * ```ts
   * import { FrameWriter } from "@noldova/desktop.protocol";
   *
   * export const writer: FrameWriter = new FrameWriter(1024 * 1024);
   * ```
   */
  public constructor(maximumFrameLength?: number);

  /**
   * Writes one message as a frame.
   *
   * @param message The message.
   * @returns The message's JSON text followed by a line break.
   * @throws ProtocolException synchronously with `FrameTooLarge` when the
   * text exceeds the maximum length.
   *
   * @example
   * ```ts
   * import { Cancel, FrameWriter } from "@noldova/desktop.protocol";
   *
   * export const frame: string = new FrameWriter().write(new Cancel("r7"));
   * ```
   */
  public write(message: WireMessage): string;
}
