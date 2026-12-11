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

import type { IKeyStroke } from "../interfaces/i-key-stroke.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";
import { KeyChord } from "./key-chord.js";
import { ShellKeys } from "./shell-keys.js";

export class WebViewWatchedKey {
  private static readonly FIELDS: readonly string[] = [Resources.nameField, Resources.keysField, Resources.toPageField];

  public readonly name: string;
  public readonly keys: readonly KeyChord[];
  public readonly toPage: boolean;

  public constructor(name: string, keys: readonly KeyChord[], toPage: boolean = false) {
    if (!Resources.memberPattern.test(name))
      throw new ArgumentException(Resources.webViewKeyNameInvalid, Resources.nameField);
    if (keys.length === 0 || keys.length > Resources.webViewKeyChordsLimit || keys.some((t, index) => keys.findIndex(u => u.key === t.key) !== index))
      throw new ArgumentException(Resources.webViewKeyChordsInvalid, Resources.keysField);
    const refused = keys.find(t => !WebViewWatchedKey.canWatch(t));
    if (!Object.isUndefined(refused))
      throw new ArgumentException(Resources.formatWebViewWatchedKeyRefused(refused.text), Resources.keysField);

    this.name = name;
    this.keys = [...keys];
    this.toPage = toPage;
  }

  public static fromJson(value: unknown, path?: string): WebViewWatchedKey {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewWatchedKey.FIELDS);
    return WireContract.create(reader, () => new WebViewWatchedKey(
      reader.readString(Resources.nameField),
      reader.readStringArray(Resources.keysField).map(t => KeyChord.parse(t, Resources.keysField)),
      reader.hasField(Resources.toPageField) ? reader.readBoolean(Resources.toPageField) : false));
  }

  public matches(stroke: IKeyStroke, platform: string): boolean {
    return this.keys.some(t => t.matches(stroke, platform));
  }

  public overlaps(chords: readonly KeyChord[], platform: string): boolean {
    return this.keys.some(t => chords.some(u => u.isSameOn(t, platform)));
  }

  public toJson(): JsonObject {
    return { [Resources.nameField]: this.name, [Resources.keysField]: this.keys.map(t => t.text), ...this.toPage ? { [Resources.toPageField]: true } : {} };
  }

  private static canWatch(chord: KeyChord): boolean {
    if (chord.hasMod || chord.hasCtrl || chord.hasAlt || chord.hasShift)
      return false;
    if (chord.isTypingKey && chord.key.token !== Resources.spaceKey)
      return false;
    return [Resources.standardPlatform, Resources.macPlatform].every(t => !ShellKeys.has(chord, t)
      && !Resources.reservedKeys.some(([owner, , reserved]) => owner === t && reserved.some(u => KeyChord.parse(u).isSameOn(chord, t))));
  }
}
