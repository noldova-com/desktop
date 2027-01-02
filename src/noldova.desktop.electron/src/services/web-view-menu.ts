/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { WebViewContextMenu, WebViewMenuAction, WebViewMenuMedia } from "@noldova/desktop.protocol";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewInput } from "../interfaces/i-web-view-input.js";
import type { IWebViewMenuParams } from "../interfaces/i-web-view-menu-params.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWebViewSession } from "../interfaces/i-web-view-session.js";
import { WebViewFrameDocument } from "../models/web-view-frame-document.js";
import { WebViewPicture } from "../models/web-view-picture.js";
import { Resources } from "../resources.js";
import type { WebViewDownloadGate } from "./web-view-download-gate.js";
import { WebViewFrameValues } from "./web-view-frame-values.js";

export class WebViewMenu {
  private static readonly MEDIA: ReadonlyMap<string, WebViewMenuMedia> = new Map(Object.values(WebViewMenuMedia).map(t => [t.toLowerCase(), t]));
  private static readonly PLAYERS: readonly string[] = [WebViewMenuMedia.Video, WebViewMenuMedia.Audio].map(t => t.toLowerCase());
  private static readonly EDITS: ReadonlyMap<WebViewMenuAction, (guest: IWebViewContents) => void> = new Map([
    [WebViewMenuAction.Undo, t => t.undo()],
    [WebViewMenuAction.Redo, t => t.redo()],
    [WebViewMenuAction.Cut, t => t.cut()],
    [WebViewMenuAction.Copy, t => t.copy()],
    [WebViewMenuAction.Paste, t => t.paste()],
    [WebViewMenuAction.PasteAndMatchStyle, t => t.pasteAndMatchStyle()],
    [WebViewMenuAction.Delete, t => t.delete()],
    [WebViewMenuAction.SelectAll, t => t.selectAll()]
  ]);

  private static readonly NO_PRESS: IWebViewPointerEvent = { type: Resources.mouseDownType, x: -1, y: -1 };

  private readonly session: IWebViewSession;
  private readonly inspectAsync: ((x: number, y: number) => Promise<boolean>) | null;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly clock: () => number;
  private readonly noteEnd: () => void;
  private readonly downloads: WebViewDownloadGate | null;
  private count: number = 0;
  private isUsed: boolean = false;
  private hasAgentInput: boolean = false;
  private shown: WebViewContextMenu | null = null;
  private picture: WebViewPicture | null = null;
  private documents: readonly WebViewFrameDocument[] = [];
  private press: IWebViewPointerEvent = WebViewMenu.NO_PRESS;
  private point: IWebViewPointerEvent = WebViewMenu.NO_PRESS;

  public constructor(session: IWebViewSession, inspectAsync: ((x: number, y: number) => Promise<boolean>) | null,
    waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, clock: () => number = Date.now, noteEnd: () => void = () => undefined,
    downloads: WebViewDownloadGate | null = null) {
    this.session = session;
    this.inspectAsync = inspectAsync;
    this.waitAsync = waitAsync;
    this.clock = clock;
    this.noteEnd = noteEnd;
    this.downloads = downloads;
  }

  public get isForPerson(): boolean {
    return !this.hasAgentInput;
  }

  public notePress(input: IWebViewPointerEvent, isRelayed: boolean, isMac: boolean): void {
    const isControlPress = isMac && input.button === Resources.mainMouseButton && Resources.controlModifiers.some(t => input.modifiers?.includes(t) === true);
    if (input.type !== Resources.mouseDownType || (input.button !== Resources.secondaryMouseButton && !isControlPress))
      return;
    this.press = input;
    this.noteAsk(isRelayed);
  }

  public noteTouch(isRelayed: boolean): void {
    this.noteAsk(isRelayed);
  }

  public noteKey(input: IWebViewInput, isRelayed: boolean): void {
    if (Resources.keyDownInputs.includes(input.type) && (input.key === Resources.contextMenuKey || (input.key === Resources.menuFunctionKey && input.shift)))
      this.noteAsk(isRelayed);
  }

  public noteAgentInput(): void {
    this.hasAgentInput = true;
  }

  public show(params: IWebViewMenuParams): WebViewContextMenu {
    this.point = this.press;
    this.documents = WebViewFrameValues.readOne(() => WebViewFrameDocument.list(params.frame)) ?? [];
    const media = WebViewMenu.MEDIA.get(params.mediaType) ?? null;
    const frame = params.frameURL === params.pageURL || params.frameURL.length === 0 ? null : params.frameURL;
    const mediaAddress = Object.isNull(media) ? null : WebViewMenu.readAddress(params.srcURL);
    const word = params.misspelledWord.length === 0 || params.formControlType === Resources.passwordControl ? null : params.misspelledWord;
    this.picture = WebViewPicture.read(params);
    this.count += 1;
    this.isUsed = false;
    const shown = new WebViewContextMenu(this.count, params.x, params.y, params.menuSourceType === Resources.keyboardMenuSource, params.pageURL, frame,
      WebViewMenu.readAddress(params.linkURL), WebViewMenu.cut(params.linkText), media, mediaAddress, WebViewMenu.readSelection(params), params.isEditable,
      word, Object.isNull(word) ? [] : params.dictionarySuggestions, this.documents.length === 0 ? [] : this.listActions(params, frame, word));
    this.shown = shown;
    if (params.isEditable && this.documents.length > 1)
      for (const own of this.documents.slice(0, 1))
        void own.rememberFieldAsync(this.count, params.formControlType, this.clock() + Resources.menuFocusTimeout);
    return shown;
  }

  public clear(): void {
    const isOpen = !Object.isNull(this.shown) && !this.isUsed;
    this.shown = null;
    this.documents = [];
    if (isOpen)
      this.noteEnd();
  }

  public noteNavigation(processId: number, routingId: number): void {
    if (this.documents.some(t => t.isIn(processId, routingId)))
      this.clear();
  }

  public async actAsync(guest: IWebViewContents, number: unknown, action: unknown, suggestion: unknown): Promise<boolean> {
    const shown = this.shown;
    const offered = shown?.actions.find(t => t === action);
    if (Object.isNull(shown) || shown.number !== number || this.isUsed || Object.isUndefined(offered) || !this.documents.every(t => t.isCurrent))
      return false;
    this.isUsed = true;
    const edit = WebViewMenu.EDITS.get(offered);
    if (!Object.isUndefined(edit))
      return await this.editAsync(guest, shown, edit);
    switch (offered) {
      case WebViewMenuAction.ReplaceMisspelling: {
        const replacement = shown.suggestions.find(t => t === suggestion);
        if (Object.isUndefined(replacement))
          return false;
        return await this.editAsync(guest, shown, t => t.replaceMisspelling(replacement));
      }
      case WebViewMenuAction.AddToDictionary:
        return this.session.addWordToSpellCheckerDictionary(String(shown.word));
      case WebViewMenuAction.SaveImage:
        return this.savePicture(guest);
      case WebViewMenuAction.CopyImage:
        guest.copyImageAt(shown.x, shown.y);
        return true;
      case WebViewMenuAction.OpenPictureInPicture:
        return await this.runAtPointAsync(guest, Resources.printWorld, Resources.formatVideoMoveScript, true);
      case WebViewMenuAction.Inspect:
        return await this.inspectAsync?.(shown.x, shown.y) === true;
      default:
        return await this.runAtPointAsync(guest, Resources.mediaWorld, (x, y) => Resources.formatMediaScript(x, y, offered), false);
    }
  }

  public async returnFocusAsync(guest: IWebViewContents, number: unknown): Promise<boolean> {
    const shown = this.shown;
    const own = this.documents.slice(0, 1);
    if (Object.isNull(shown) || shown.number !== number || !shown.isEditable || this.hasAgentInput || !this.documents.every(t => t.isCurrent))
      return false;
    if (WebViewMenu.isFocusIn(guest, own) || !WebViewMenu.isFocusIn(guest, this.documents.slice(-1)))
      return false;
    return await this.focusFieldAsync(own, true);
  }

  private savePicture(guest: IWebViewContents): boolean {
    const picture = this.picture;
    if (Object.isNull(picture) || this.downloads?.allowsPicture !== true)
      return false;
    this.downloads.expectPicture(picture.address);
    guest.downloadURL(picture.address, picture.referrer);
    return true;
  }

  private async runAtPointAsync(guest: IWebViewContents, world: string, format: (x: number, y: number) => string, isPress: boolean): Promise<boolean> {
    const point = this.point;
    const zoom = guest.getZoomFactor();
    return await guest.executeJavaScriptInNamedWorld(world, format(point.x / zoom, point.y / zoom), isPress).catch(() => false) === true;
  }

  private noteAsk(isRelayed: boolean): void {
    this.hasAgentInput = isRelayed;
  }

  private async editAsync(guest: IWebViewContents, shown: WebViewContextMenu, edit: (guest: IWebViewContents) => void): Promise<boolean> {
    const own = this.documents.slice(0, 1);
    const page = this.documents.slice(-1);
    if (!this.hasAgentInput && !WebViewMenu.isFocusIn(guest, own) && WebViewMenu.isFocusIn(guest, page)) {
      const isFocused = await this.focusFieldAsync(own, shown.isEditable);
      if (!isFocused || this.shown !== shown || !this.documents.every(t => t.isCurrent))
        return false;
    }
    if (this.hasAgentInput || !WebViewMenu.isFocusIn(guest, own))
      return false;
    edit(guest);
    return true;
  }

  private async focusFieldAsync(documents: readonly WebViewFrameDocument[], isEditable: boolean): Promise<boolean> {
    const abort = new AbortController();
    const until = this.clock() + Resources.menuFocusTimeout;
    const late = this.waitAsync(Resources.menuFocusTimeout, abort.signal).then(() => false, () => false);
    const isFocused = await Promise.race([...documents.map(t => t.focusFieldAsync(this.count, isEditable, until)), late]);
    abort.abort();
    return isFocused;
  }

  private listActions(params: IWebViewMenuParams, frame: string | null, word: string | null): readonly WebViewMenuAction[] {
    const edit = params.editFlags;
    const media = params.mediaFlags;
    const isReached = Object.isNull(frame) || WebViewMenu.isSameOrigin(frame, params.pageURL);
    const isPlayer = isReached && params.menuSourceType === Resources.mouseMenuSource && WebViewMenu.PLAYERS.includes(params.mediaType) && !media.inError;
    const isAudible = isPlayer && media.hasAudio;
    const isLoopable = isPlayer && media.canLoop;
    const hasSwitch = isPlayer && media.canToggleControls;
    const offers: ReadonlyMap<WebViewMenuAction, boolean> = new Map([
      [WebViewMenuAction.Undo, edit.canUndo],
      [WebViewMenuAction.Redo, edit.canRedo],
      [WebViewMenuAction.Cut, edit.canCut],
      [WebViewMenuAction.Copy, edit.canCopy && !(isReached && WebViewPicture.isWholeDocument(params))],
      [WebViewMenuAction.Paste, params.isEditable],
      [WebViewMenuAction.PasteAndMatchStyle, params.isEditable && edit.canEditRichly],
      [WebViewMenuAction.Delete, edit.canDelete],
      [WebViewMenuAction.SelectAll, edit.canSelectAll],
      [WebViewMenuAction.ReplaceMisspelling, !Object.isNull(word) && params.dictionarySuggestions.length > 0],
      [WebViewMenuAction.AddToDictionary, Resources.dictionaryWordPattern.test(word ?? String.empty)],
      [WebViewMenuAction.SaveImage, !Object.isNull(this.picture) && this.downloads?.allowsPicture === true],
      [WebViewMenuAction.CopyImage, isReached && params.hasImageContents],
      [WebViewMenuAction.PlayMedia, isPlayer && media.isPaused],
      [WebViewMenuAction.PauseMedia, isPlayer && !media.isPaused],
      [WebViewMenuAction.MuteMedia, isAudible && !media.isMuted],
      [WebViewMenuAction.UnmuteMedia, isAudible && media.isMuted],
      [WebViewMenuAction.LoopMedia, isLoopable && !media.isLooping],
      [WebViewMenuAction.StopLoopingMedia, isLoopable && media.isLooping],
      [WebViewMenuAction.ShowMediaControls, hasSwitch && !media.isControlsVisible],
      [WebViewMenuAction.HideMediaControls, hasSwitch && media.isControlsVisible],
      [WebViewMenuAction.OpenPictureInPicture, isPlayer && media.canShowPictureInPicture && !media.isShowingPictureInPicture],
      [WebViewMenuAction.Inspect, !Object.isNull(this.inspectAsync)]
    ]);
    return [...offers].filter(([, isOffered]) => isOffered).map(([action]) => action);
  }

  private static isFocusIn(guest: IWebViewContents, documents: readonly WebViewFrameDocument[]): boolean {
    const focused = guest.readFocusedFrame();
    return !Object.isNull(focused) && WebViewFrameValues.readOne(() => documents.some(t => t.isIn(focused.processId, focused.routingId))) === true;
  }

  private static readSelection(params: IWebViewMenuParams): string {
    const isSecret = params.formControlType === Resources.passwordControl || Resources.maskedTextPattern.test(params.selectionText);
    return isSecret ? String.empty : WebViewMenu.cut(params.selectionText);
  }

  private static readAddress(address: string): string | null {
    return address.length === 0 || address.length > Resources.webViewAddressLimit ? null : address;
  }

  private static cut(text: string): string {
    return text.slice(0, Resources.webViewMenuTextLimit);
  }

  private static isSameOrigin(frame: string, page: string): boolean {
    const origin = URL.parse(frame)?.origin ?? Resources.nullOrigin;
    return origin !== Resources.nullOrigin && origin === URL.parse(page)?.origin;
  }
}
