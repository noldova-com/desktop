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

import { WebViewMenuAction } from "../enums/web-view-menu-action.js";
import { WebViewMenuMedia } from "../enums/web-view-menu-media.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class WebViewContextMenu {
  private static readonly FIELDS: readonly string[] = [Resources.numberField, Resources.xField, Resources.yField, Resources.isKeyboardField, Resources.pageField, Resources.frameField,
    Resources.linkField, Resources.linkTextField, Resources.mediaField, Resources.mediaAddressField, Resources.selectionField, Resources.isEditableField,
    Resources.wordField, Resources.suggestionsField, Resources.actionsField];
  private static readonly MEDIA: readonly WebViewMenuMedia[] = Object.values(WebViewMenuMedia);
  private static readonly ACTIONS: readonly WebViewMenuAction[] = Object.values(WebViewMenuAction);

  public readonly number: number;
  public readonly x: number;
  public readonly y: number;
  public readonly isKeyboard: boolean;
  public readonly page: string;
  public readonly frame: string | null;
  public readonly link: string | null;
  public readonly linkText: string;
  public readonly media: WebViewMenuMedia | null;
  public readonly mediaAddress: string | null;
  public readonly selection: string;
  public readonly isEditable: boolean;
  public readonly word: string | null;
  public readonly suggestions: readonly string[];
  public readonly actions: readonly WebViewMenuAction[];

  public constructor(number: number, x: number, y: number, isKeyboard: boolean, page: string, frame: string | null, link: string | null, linkText: string,
    media: WebViewMenuMedia | null, mediaAddress: string | null, selection: string, isEditable: boolean, word: string | null, suggestions: readonly string[],
    actions: readonly WebViewMenuAction[]) {
    if (!Number.isSafeInteger(number) || number < 1)
      throw new ArgumentException(Resources.webViewMenuNumberInvalid, Resources.numberField);
    if (!Number.isSafeInteger(x))
      throw new ArgumentException(Resources.webViewMenuPointInvalid, Resources.xField);
    if (!Number.isSafeInteger(y))
      throw new ArgumentException(Resources.webViewMenuPointInvalid, Resources.yField);
    if (Object.isNull(media) && !Object.isNull(mediaAddress))
      throw new ArgumentException(Resources.webViewMenuMediaInvalid, Resources.mediaAddressField);
    if (Object.isNull(word) ? suggestions.length > 0 : word.length === 0)
      throw new ArgumentException(Resources.webViewMenuWordInvalid, Resources.wordField);
    if (new Set(actions).size !== actions.length)
      throw new ArgumentException(Resources.webViewMenuActionsInvalid, Resources.actionsField);

    this.number = number;
    this.x = x;
    this.y = y;
    this.isKeyboard = isKeyboard;
    this.page = page;
    this.frame = frame;
    this.link = link;
    this.linkText = linkText;
    this.media = media;
    this.mediaAddress = mediaAddress;
    this.selection = selection;
    this.isEditable = isEditable;
    this.word = word;
    this.suggestions = [...suggestions];
    this.actions = [...actions];
  }

  public static fromJson(value: unknown, path?: string): WebViewContextMenu {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewContextMenu.FIELDS);
    return WireContract.create(reader, () => new WebViewContextMenu(
      reader.readInteger(Resources.numberField),
      reader.readInteger(Resources.xField),
      reader.readInteger(Resources.yField),
      reader.readBoolean(Resources.isKeyboardField),
      reader.readString(Resources.pageField),
      reader.hasField(Resources.frameField) ? reader.readString(Resources.frameField) : null,
      reader.hasField(Resources.linkField) ? reader.readString(Resources.linkField) : null,
      reader.readString(Resources.linkTextField),
      reader.hasField(Resources.mediaField) ? reader.readOneOf(Resources.mediaField, WebViewContextMenu.MEDIA) : null,
      reader.hasField(Resources.mediaAddressField) ? reader.readString(Resources.mediaAddressField) : null,
      reader.readString(Resources.selectionField),
      reader.readBoolean(Resources.isEditableField),
      reader.hasField(Resources.wordField) ? reader.readString(Resources.wordField) : null,
      reader.readStringArray(Resources.suggestionsField),
      WebViewContextMenu.readActions(reader)));
  }

  public toJson(): JsonObject {
    return {
      [Resources.numberField]: this.number,
      [Resources.xField]: this.x,
      [Resources.yField]: this.y,
      [Resources.isKeyboardField]: this.isKeyboard,
      [Resources.pageField]: this.page,
      ...Object.isNull(this.frame) ? {} : { [Resources.frameField]: this.frame },
      ...Object.isNull(this.link) ? {} : { [Resources.linkField]: this.link },
      [Resources.linkTextField]: this.linkText,
      ...Object.isNull(this.media) ? {} : { [Resources.mediaField]: this.media },
      ...Object.isNull(this.mediaAddress) ? {} : { [Resources.mediaAddressField]: this.mediaAddress },
      [Resources.selectionField]: this.selection,
      [Resources.isEditableField]: this.isEditable,
      ...Object.isNull(this.word) ? {} : { [Resources.wordField]: this.word },
      [Resources.suggestionsField]: [...this.suggestions],
      [Resources.actionsField]: [...this.actions]
    };
  }

  private static readActions(reader: JsonReader): readonly WebViewMenuAction[] {
    const names = reader.readStringArray(Resources.actionsField);
    const actions = WebViewContextMenu.ACTIONS.filter(t => names.includes(t));
    if (actions.length !== names.length)
      throw new ArgumentException(Resources.webViewMenuActionsInvalid, Resources.actionsField);
    return actions;
  }
}
