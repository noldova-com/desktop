/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";

import type { IKeyStroke } from "../interfaces/i-key-stroke.js";
import { Resources } from "../resources.js";
import { KeyName } from "./key-name.js";
import type { QualifiedName } from "./qualified-name.js";

export class KeyChord {
  public readonly hasMod: boolean;
  public readonly hasCtrl: boolean;
  public readonly hasAlt: boolean;
  public readonly hasShift: boolean;
  public readonly key: KeyName;
  public readonly text: string;
  public readonly second: KeyChord | null;

  private constructor(hasMod: boolean, hasCtrl: boolean, hasAlt: boolean, hasShift: boolean, key: KeyName, second: KeyChord | null = null) {
    this.hasMod = hasMod;
    this.hasCtrl = hasCtrl;
    this.hasAlt = hasAlt;
    this.hasShift = hasShift;
    this.key = key;
    this.second = second;
    const first = [...Resources.modifierTokens.filter((_, index) => [hasMod, hasCtrl, hasAlt, hasShift][index]), key.token].join(Resources.keySeparator);
    this.text = Object.isNull(second) ? first : first + Resources.pressSeparator + second.text;
  }

  public get first(): KeyChord {
    return Object.isNull(this.second) ? this : new KeyChord(this.hasMod, this.hasCtrl, this.hasAlt, this.hasShift, this.key);
  }

  public get isTypingKey(): boolean {
    return !this.hasMod && !this.hasCtrl && !this.hasAlt && !this.key.isFunctionKey;
  }

  public static find(text: string): KeyChord | null {
    const chord = KeyChord.read(text);
    return Object.isNull(chord) || chord.isAmbiguous ? null : chord;
  }

  public static findBinding(text: string): KeyChord | null {
    const presses = text.split(Resources.pressSeparator);
    if (presses.length === 1)
      return KeyChord.find(text);
    if (presses.length !== 2)
      return null;
    const first = KeyChord.find(String(presses[0]));
    const second = KeyChord.find(String(presses[1]));
    if (Object.isNull(first) || !(first.hasMod || first.hasCtrl || first.hasAlt) || Object.isNull(second) || second.key.token === Resources.cancelPress)
      return null;
    return new KeyChord(first.hasMod, first.hasCtrl, first.hasAlt, first.hasShift, first.key, second);
  }

  public static parse(text: string, parameterName: string = Resources.keyParameterName): KeyChord {
    const chord = KeyChord.read(text);
    if (Object.isNull(chord))
      throw new ArgumentException(Resources.formatKeyInvalid(text), parameterName);
    if (chord.isAmbiguous)
      throw new ArgumentException(Resources.formatKeyAmbiguous(text), parameterName);
    return chord;
  }

  public static parseDefault(text: string, parameterName: string = Resources.keyParameterName): KeyChord {
    const chord = text.includes(Resources.pressSeparator) ? KeyChord.findBinding(text) : KeyChord.parse(text, parameterName);
    if (Object.isNull(chord))
      throw new ArgumentException(Resources.formatKeyInvalid(text), parameterName);
    if (chord.isTypingKey)
      throw new ArgumentException(Resources.formatKeyNeedsModifier(chord.text), parameterName);

    const owner = chord.findReservedOwner(null);
    if (!Object.isNull(owner))
      throw new ArgumentException(Resources.formatKeyReserved(chord.text, owner), parameterName);
    return chord;
  }

  public static fromStroke(stroke: IKeyStroke, platform: string): KeyChord | null {
    const isMac = platform === Resources.macPlatform;
    const key = KeyName.fromStroke(stroke);
    if (Object.isUndefined(key) || (!isMac && stroke.metaKey))
      return null;
    const chord = new KeyChord(isMac ? stroke.metaKey : stroke.ctrlKey, isMac && stroke.ctrlKey, stroke.altKey, stroke.shiftKey, key);
    return chord.isAmbiguous ? null : chord;
  }

  public findReservedOwner(command: QualifiedName | null): string | null {
    if (!Object.isNull(this.second))
      return this.first.findReservedOwner(null) ?? this.second.findReservedOwner(null);
    if (command?.isShell === true && Resources.shellCommandKeys.includes(this.text))
      return null;
    return Resources.reservedKeys.find(([platform, , reserved]) => reserved.some(t => KeyChord.parse(t).isSameOn(this, platform)))?.[1] ?? null;
  }

  public canBind(command: QualifiedName): boolean {
    if (!Object.isNull(this.second) && command.isShell && command.member === Resources.stopAgentControlMember)
      return false;
    return !this.isTypingKey && Object.isNull(this.findReservedOwner(command));
  }

  public matches(stroke: IKeyStroke, platform: string): boolean {
    const isMac = platform === Resources.macPlatform;
    return Object.isNull(this.second) && stroke.ctrlKey === (isMac ? this.hasCtrl : this.hasMod || this.hasCtrl)
      && stroke.metaKey === (isMac && this.hasMod)
      && stroke.altKey === this.hasAlt
      && stroke.shiftKey === this.hasShift
      && this.key.matches(stroke);
  }

  public isSameOn(other: KeyChord, platform: string): boolean {
    const isMac = platform === Resources.macPlatform;
    if (!Object.isNull(this.second) || !Object.isNull(other.second))
      return !Object.isNull(this.second) && !Object.isNull(other.second) && this.first.isSameOn(other.first, platform) && this.second.isSameOn(other.second, platform);
    return other.key === this.key
      && other.hasAlt === this.hasAlt
      && other.hasShift === this.hasShift
      && (isMac
        ? other.hasMod === this.hasMod && other.hasCtrl === this.hasCtrl
        : (other.hasMod || other.hasCtrl) === (this.hasMod || this.hasCtrl));
  }

  public label(platform: string): string {
    if (!Object.isNull(this.second))
      return this.first.label(platform) + Resources.pressLabelSeparator + this.second.label(platform);
    const isMac = platform === Resources.macPlatform;
    if (isMac) {
      const symbols = [[this.hasCtrl, Resources.macControlSymbol], [this.hasAlt, Resources.macOptionSymbol], [this.hasShift, Resources.macShiftSymbol], [this.hasMod, Resources.macCommandSymbol]] as const;
      return `${symbols.filter(t => t[0]).map(t => t[1]).join(String.empty)}${this.key.label(true)}`;
    }
    const names = [[this.hasMod || this.hasCtrl, Resources.controlLabel], [this.hasAlt, Resources.altLabel], [this.hasShift, Resources.shiftLabel]] as const;
    return [...names.filter(t => t[0]).map(t => t[1]), this.key.label(false)].join(Resources.keySeparator);
  }

  public ariaKeyShortcuts(platform: string): string {
    if (!Object.isNull(this.second))
      return String.empty;
    const isMac = platform === Resources.macPlatform;
    const modifiers = isMac
      ? [[this.hasCtrl, Resources.ariaControlKey], [this.hasAlt, Resources.ariaAltKey], [this.hasShift, Resources.ariaShiftKey], [this.hasMod, Resources.ariaMetaKey]] as const
      : [[this.hasMod || this.hasCtrl, Resources.ariaControlKey], [this.hasAlt, Resources.ariaAltKey], [this.hasShift, Resources.ariaShiftKey]] as const;
    return [...modifiers.filter(t => t[0]).map(t => t[1]), this.key.ariaKey].join(Resources.keySeparator);
  }

  public toString(): string {
    return this.text;
  }

  private get isAmbiguous(): boolean {
    return this.hasMod && this.hasCtrl;
  }

  private static read(text: string): KeyChord | null {
    const tokens = text.split(Resources.keySeparator);
    const key = KeyName.find(String(tokens.pop()));
    const modifiers = new Set(tokens);
    if (Object.isUndefined(key) || modifiers.size !== tokens.length || tokens.some(t => !Resources.modifierTokens.includes(t)))
      return null;
    return new KeyChord(modifiers.has(Resources.modToken), modifiers.has(Resources.ctrlToken), modifiers.has(Resources.altToken), modifiers.has(Resources.shiftToken), key);
  }
}
