/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { WebViewAction } from "../enums/web-view-action.js";
import { WebViewEventKind } from "../enums/web-view-event-kind.js";
import { WebViewPermission } from "../enums/web-view-permission.js";
import { WebViewCertificateProblem } from "../enums/web-view-certificate-problem.js";
import { WebViewToolsDock } from "../enums/web-view-tools-dock.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";
import { WebViewContextMenu } from "./web-view-context-menu.js";
import { WebViewDownload } from "./web-view-download.js";
import { WebViewKeyAccount } from "./web-view-key-account.js";
import { WebViewPane } from "./web-view-pane.js";

export class WebViewEvent {
  private static readonly FIELDS: readonly string[] = [Resources.moduleField, Resources.viewField, Resources.kindField, Resources.detailsField];
  private static readonly KINDS: readonly WebViewEventKind[] = Object.values(WebViewEventKind);
  private static readonly PERMISSIONS: readonly string[] = Object.values(WebViewPermission);
  private static readonly TEXT: (value: unknown) => boolean = t => Object.isString(t);
  private static readonly TEXT_OR_NULL: (value: unknown) => boolean = t => Object.isString(t) || Object.isNull(t);
  private static readonly TEXT_OR_ABSENT: (value: unknown) => boolean = t => Object.isString(t) || Object.isUndefined(t);
  private static readonly FLAG: (value: unknown) => boolean = t => Object.isBoolean(t);
  private static readonly FLAG_OR_ABSENT: (value: unknown) => boolean = t => Object.isBoolean(t) || Object.isUndefined(t);
  private static readonly FRAME: (value: unknown) => boolean = t => Number.isSafeInteger(t) && Number(t) > 0;
  private static readonly WHOLE: (value: unknown) => boolean = t => Number.isSafeInteger(t);
  private static readonly OBJECT: (value: unknown) => boolean = t => Object.isPlainObject(t);
  private static readonly COUNT: (value: unknown) => boolean = t => Number.isSafeInteger(t) && Number(t) >= 0;
  private static readonly LOAD: (value: unknown) => boolean = t => Object.isNullOrUndefined(t) || Number.isSafeInteger(t) && Number(t) > 0;
  private static readonly FACTOR: (value: unknown) => boolean = t => Object.isNumber(t) && t >= Resources.webViewZoomMinimum && t <= Resources.webViewZoomMaximum;
  private static readonly ICON: (value: unknown) => boolean = t => Object.isNull(t) || (Object.isString(t) && t.length <= Resources.webViewIconLengthLimit && Resources.webViewIconPattern.test(t));
  private static readonly PERMISSION_LIST: (value: unknown) => boolean = t => Array.isArray(t) && t.length > 0 && new Set(t).size === t.length && t.every(u => WebViewEvent.PERMISSIONS.includes(String(u)));
  private static readonly ACCOUNTS: (value: unknown) => boolean = t => Array.isArray(t) && t.length <= Resources.webViewKeyAccountsLimit
    && t.every(u => WebViewEvent.isReadable(u, v => WebViewKeyAccount.fromJson(v)));
  private static readonly PROBLEMS: readonly string[] = Object.values(WebViewCertificateProblem);
  private static readonly PROBLEM_OR_ABSENT: (value: unknown) => boolean = t => Object.isUndefined(t) || WebViewEvent.PROBLEMS.includes(String(t));
  private static readonly DOCKS: readonly string[] = Object.values(WebViewToolsDock);
  private static readonly DOCK_OR_ABSENT: (value: unknown) => boolean = t => Object.isUndefined(t) || WebViewEvent.DOCKS.includes(String(t));
  private static readonly SHARE_OR_ABSENT: (value: unknown) => boolean = t => Object.isUndefined(t) || Object.isNumber(t) && t > 0 && t < 1;
  private static readonly MOVE: (value: unknown) => boolean = t => t === WebViewAction.Back || t === WebViewAction.Forward;
  private static readonly DETAILS: Readonly<Record<WebViewEventKind, ReadonlyMap<string, (value: unknown) => boolean>>> = {
    [WebViewEventKind.Opened]: new Map([[Resources.paneField, WebViewEvent.OBJECT], [Resources.profileKeyField, WebViewEvent.TEXT]]),
    [WebViewEventKind.Closed]: new Map(),
    [WebViewEventKind.State]: new Map([
      [Resources.addressField, WebViewEvent.TEXT], [Resources.titleField, WebViewEvent.TEXT], [Resources.isLoadingField, WebViewEvent.FLAG],
      [Resources.canGoBackField, WebViewEvent.FLAG], [Resources.canGoForwardField, WebViewEvent.FLAG], [Resources.isPdfHiddenField, WebViewEvent.FLAG_OR_ABSENT],
      [Resources.loadField, WebViewEvent.LOAD], [Resources.isUntrustedField, WebViewEvent.FLAG_OR_ABSENT]
    ]),
    [WebViewEventKind.LoadFailed]: new Map([
      [Resources.addressField, WebViewEvent.TEXT], [Resources.codeField, WebViewEvent.WHOLE], [Resources.descriptionField, WebViewEvent.TEXT],
      [Resources.certificateField, WebViewEvent.PROBLEM_OR_ABSENT], [Resources.isStrictField, WebViewEvent.FLAG_OR_ABSENT], [Resources.idField, WebViewEvent.TEXT_OR_ABSENT]
    ]),
    [WebViewEventKind.LinkPressed]: new Map([[Resources.addressField, WebViewEvent.TEXT]]),
    [WebViewEventKind.PageUsed]: new Map([[Resources.originField, WebViewEvent.TEXT], [Resources.isPopUpField, WebViewEvent.FLAG_OR_ABSENT]]),
    [WebViewEventKind.NavigationRefused]: new Map([
      [Resources.addressField, WebViewEvent.TEXT], [Resources.originField, WebViewEvent.TEXT], [Resources.isRedirectField, WebViewEvent.FLAG], [Resources.fromPressField, WebViewEvent.FLAG_OR_ABSENT],
      [Resources.isUnreachableField, WebViewEvent.FLAG_OR_ABSENT], [Resources.isProxiedField, WebViewEvent.FLAG_OR_ABSENT],
      [Resources.isAppPortField, WebViewEvent.FLAG_OR_ABSENT], [Resources.isOnNetworkField, WebViewEvent.FLAG_OR_ABSENT]
    ]),
    [WebViewEventKind.FrameNavigationRefused]: new Map([
      [Resources.addressField, WebViewEvent.TEXT], [Resources.originField, WebViewEvent.TEXT], [Resources.isRedirectField, WebViewEvent.FLAG], [Resources.frameIdField, WebViewEvent.FRAME]
    ]),
    [WebViewEventKind.PopUpRefused]: new Map([[Resources.originField, WebViewEvent.TEXT]]),
    [WebViewEventKind.Crashed]: new Map(),
    [WebViewEventKind.ProfileCleared]: new Map([[Resources.profileKeyField, WebViewEvent.TEXT]]),
    [WebViewEventKind.RequestRefused]: new Map([[Resources.requestField, WebViewEvent.TEXT], [Resources.originField, WebViewEvent.TEXT]]),
    [WebViewEventKind.PermissionRequested]: new Map([
      [Resources.idField, WebViewEvent.TEXT], [Resources.originField, WebViewEvent.TEXT], [Resources.permissionsField, WebViewEvent.PERMISSION_LIST], [Resources.fromPressField, WebViewEvent.FLAG],
      [Resources.canRememberField, WebViewEvent.FLAG]
    ]),
    [WebViewEventKind.PermissionSettled]: new Map([[Resources.idField, WebViewEvent.TEXT]]),
    [WebViewEventKind.AppLinkRequested]: new Map([
      [Resources.idField, WebViewEvent.TEXT], [Resources.originField, WebViewEvent.TEXT], [Resources.schemeField, WebViewEvent.TEXT], [Resources.appField, WebViewEvent.TEXT]
    ]),
    [WebViewEventKind.AppLinkSettled]: new Map([[Resources.idField, WebViewEvent.TEXT]]),
    [WebViewEventKind.SignInRequested]: new Map([
      [Resources.idField, WebViewEvent.TEXT], [Resources.hostField, WebViewEvent.TEXT], [Resources.isProxyField, WebViewEvent.FLAG], [Resources.isSecureField, WebViewEvent.FLAG],
      [Resources.isRetryField, WebViewEvent.FLAG]
    ]),
    [WebViewEventKind.SignInSettled]: new Map([[Resources.idField, WebViewEvent.TEXT]]),
    [WebViewEventKind.SoundChanged]: new Map([[Resources.isPlayingField, WebViewEvent.FLAG], [Resources.isMutedField, WebViewEvent.FLAG]]),
    [WebViewEventKind.PermissionUsed]: new Map([[Resources.originField, WebViewEvent.TEXT], [Resources.permissionsField, WebViewEvent.PERMISSION_LIST]]),
    [WebViewEventKind.DevicesEnded]: new Map([[Resources.originField, WebViewEvent.TEXT], [Resources.permissionsField, WebViewEvent.PERMISSION_LIST]]),
    [WebViewEventKind.FilesGiven]: new Map([[Resources.originField, WebViewEvent.TEXT]]),
    [WebViewEventKind.NewWindowRequested]: new Map([[Resources.addressField, WebViewEvent.TEXT], [Resources.hadRecentInputField, WebViewEvent.FLAG], [Resources.originField, WebViewEvent.TEXT_OR_NULL],
      [Resources.dispositionField, WebViewEvent.TEXT_OR_ABSENT], [Resources.fromPressField, WebViewEvent.FLAG_OR_ABSENT], [Resources.fromLinkField, WebViewEvent.FLAG_OR_ABSENT],
      [Resources.formField, WebViewEvent.TEXT_OR_ABSENT], [Resources.linkPressField, WebViewEvent.TEXT_OR_ABSENT]]),
    [WebViewEventKind.Protocol]: new Map([[Resources.methodField, WebViewEvent.TEXT], [Resources.paramsField, WebViewEvent.OBJECT], [Resources.isCutField, WebViewEvent.FLAG]]),
    [WebViewEventKind.Dropped]: new Map([[Resources.countField, WebViewEvent.WHOLE]]),
    [WebViewEventKind.Key]: new Map([[Resources.nameField, WebViewEvent.TEXT]]),
    [WebViewEventKind.WatchedKey]: new Map([[Resources.nameField, WebViewEvent.TEXT], [Resources.isDownField, WebViewEvent.FLAG]]),
    [WebViewEventKind.History]: new Map([[Resources.actionField, WebViewEvent.MOVE]]),
    [WebViewEventKind.Zoom]: new Map([[Resources.factorField, WebViewEvent.FACTOR], [Resources.bySiteField, WebViewEvent.FLAG_OR_ABSENT]]),
    [WebViewEventKind.Found]: new Map([[Resources.matchesField, WebViewEvent.COUNT], [Resources.activeField, WebViewEvent.COUNT]]),
    [WebViewEventKind.Favicon]: new Map([[Resources.imageField, WebViewEvent.ICON]]),
    [WebViewEventKind.Controlled]: new Map([[Resources.isControlledField, WebViewEvent.FLAG]]),
    [WebViewEventKind.FullScreen]: new Map([[Resources.isFullScreenField, WebViewEvent.FLAG], [Resources.originField, WebViewEvent.TEXT_OR_NULL]]),
    [WebViewEventKind.Download]: new Map([[Resources.downloadField, WebViewEvent.OBJECT]]),
    [WebViewEventKind.DownloadsRunning]: new Map([[Resources.runningField, WebViewEvent.COUNT]]),
    [WebViewEventKind.ContextMenu]: new Map([[Resources.menuField, WebViewEvent.OBJECT]]),
    [WebViewEventKind.DeveloperTools]: new Map([
      [Resources.isOpenField, WebViewEvent.FLAG], [Resources.dockField, WebViewEvent.DOCK_OR_ABSENT], [Resources.shareField, WebViewEvent.SHARE_OR_ABSENT]
    ]),
    [WebViewEventKind.PictureInPicture]: new Map([[Resources.isOpenField, WebViewEvent.FLAG], [Resources.isAskedBackField, WebViewEvent.FLAG]]),
    [WebViewEventKind.SecurityKeyRequested]: new Map([
      [Resources.idField, WebViewEvent.TEXT], [Resources.originField, WebViewEvent.TEXT], [Resources.frameOriginField, WebViewEvent.TEXT_OR_NULL], [Resources.accountsField, WebViewEvent.ACCOUNTS]
    ]),
    [WebViewEventKind.SecurityKeySettled]: new Map([[Resources.idField, WebViewEvent.TEXT]])
  };

  public readonly module: string;
  public readonly view: string;
  public readonly kind: WebViewEventKind;
  public readonly details: JsonObject;

  public constructor(module: string, view: string, kind: WebViewEventKind, details: JsonObject = {}) {
    if (!Resources.ownerPattern.test(module) || module === Resources.shellOwner)
      throw new ArgumentException(Resources.webViewModuleInvalid, Resources.moduleField);
    if (String.isNullOrWhitespace(view))
      throw new ArgumentException(Resources.webViewIdInvalid, Resources.viewField);
    if (!WebViewEvent.hasDetails(kind, details))
      throw new ArgumentException(Resources.formatWebViewEventInvalid(kind), Resources.detailsField);

    this.module = module;
    this.view = view;
    this.kind = kind;
    this.details = { ...details };
  }

  public static fromJson(value: unknown, path?: string): WebViewEvent {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewEvent.FIELDS);
    return WireContract.create(reader, () => new WebViewEvent(
      reader.readString(Resources.moduleField),
      reader.readString(Resources.viewField),
      reader.readOneOf(Resources.kindField, WebViewEvent.KINDS),
      reader.hasField(Resources.detailsField) ? reader.readObject(Resources.detailsField).toJson() : {}));
  }

  public toJson(): JsonObject {
    return {
      [Resources.moduleField]: this.module,
      [Resources.viewField]: this.view,
      [Resources.kindField]: this.kind,
      ...Object.keys(this.details).length === 0 ? {} : { [Resources.detailsField]: this.details }
    };
  }

  private static hasDetails(kind: WebViewEventKind, details: JsonObject): boolean {
    const types = WebViewEvent.DETAILS[kind];
    const names = Object.keys(details);
    if (!names.every(t => types.has(t)))
      return false;
    if (![...types].every(([name, isOfType]) => isOfType(details[name])))
      return false;
    const profileKey = details[Resources.profileKeyField];
    const request = details[Resources.requestField];
    return (Object.isUndefined(profileKey) || Resources.profileKeyPattern.test(String(profileKey)))
      && (Object.isUndefined(request) || Resources.webViewRefusedRequests.includes(String(request)))
      && (kind !== WebViewEventKind.Opened || WebViewEvent.isReadable(details[Resources.paneField], t => WebViewPane.fromJson(t)))
      && (kind !== WebViewEventKind.Download || WebViewEvent.isReadable(details[Resources.downloadField], t => WebViewDownload.fromJson(t)))
      && (kind !== WebViewEventKind.ContextMenu || WebViewEvent.isReadable(details[Resources.menuField], t => WebViewContextMenu.fromJson(t)))
      && (kind !== WebViewEventKind.Dropped || Number(details[Resources.countField]) > 0)
      && (kind !== WebViewEventKind.Found || Number(details[Resources.activeField]) <= Number(details[Resources.matchesField]));
  }

  private static isReadable(value: unknown, read: (value: unknown) => unknown): boolean {
    try {
      read(value);
      return true;
    }
    catch {
      return false;
    }
  }
}
