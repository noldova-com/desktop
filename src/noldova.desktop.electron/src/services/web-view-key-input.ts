/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import type { KeyboardInputEvent } from "electron";

import type { IWebViewInput } from "../interfaces/i-web-view-input.js";
import type { IWebViewKeyEvent } from "../interfaces/i-web-view-key-event.js";
import { Resources } from "../resources.js";

export class WebViewKeyInput {
  public static read(params: JsonObject): readonly IWebViewKeyEvent[] {
    const key = WebViewKeyInput.readText(params[Resources.keyField]);
    const text = WebViewKeyInput.readText(params[Resources.textField]);
    const flags = Number.isSafeInteger(params[Resources.modifiersField]) ? Number(params[Resources.modifiersField]) : 0;
    const modifiers = [
      ...Resources.keyModifiers.filter(t => t.isIn(flags)).map(t => t.name),
      ...params[Resources.autoRepeatField] === true ? [Resources.autoRepeatModifier] : []
    ];
    const keyCode = Resources.webViewKeyNames.get(key) ?? key;
    const press = (type: "keyDown" | "keyUp"): IWebViewKeyEvent[] => keyCode.length === 0 ? [] : [{ type, keyCode, modifiers }];
    const type = params[Resources.typeField];
    if (type === Resources.rawKeyDownType)
      return press("keyDown");
    if (type === Resources.keyDownType)
      return keyCode.length === 0 ? [] : [...press("keyDown"), ...WebViewKeyInput.type(text, modifiers)];
    if (type === Resources.charType)
      return WebViewKeyInput.type(text.length > 0 ? text : key, modifiers);
    return type === Resources.keyUpType ? press("keyUp") : [];
  }

  public static fromInput(input: IWebViewInput, platform: string, copy: IWebViewKeyEvent["modifiers"] = []): readonly IWebViewKeyEvent[] {
    const flags = (input.alt ? Resources.altModifier : 0) | (input.control ? Resources.ctrlModifier : 0) | (input.meta ? Resources.metaModifier : 0) | (input.shift ? Resources.shiftModifier : 0);
    const modifiers = [
      ...Resources.keyModifiers.filter(t => t.isIn(flags)).map(t => t.name),
      ...input.isAutoRepeat ? [Resources.autoRepeatModifier] : []
    ];
    const keyCode = Resources.webViewKeyNames.get(input.key) ?? input.key;
    if (!Resources.keyDownInputs.includes(input.type))
      return [{ type: "keyUp", keyCode, modifiers }];
    const text = Resources.webViewKeyTexts.get(input.key) ?? input.key;
    const typesText = [...text].length === 1 && !input.meta && (input.alt ? input.control || platform === Resources.macPlatform : !input.control);
    return [{ type: "keyDown", keyCode, modifiers: [...modifiers, ...copy] }, ...typesText ? WebViewKeyInput.type(text, modifiers) : []];
  }

  public static readCopy(input: IWebViewInput): IWebViewKeyEvent["modifiers"] | null {
    const copies = [Resources.firstDeclinedCopy, Resources.secondDeclinedCopy, Resources.relayedCopy];
    return copies.find(t => Resources.copyButtons.every(u => t.includes(u) === (input.modifiers?.includes(u) === true))) ?? null;
  }

  public static usesClipboard(event: IWebViewKeyEvent): boolean {
    const modifiers = Resources.clipboardKeys.get(event.keyCode.toLowerCase());
    return !Object.isUndefined(modifiers) && (modifiers.length === 0 || modifiers.some(t => event.modifiers.includes(t)));
  }

  public static usesClipboardNumber(params: JsonObject): boolean {
    const modifiers = Resources.clipboardKeyNumbers.get(Number(params[Resources.keyNumberField]));
    return !Object.isUndefined(modifiers) && (modifiers & Number(params[Resources.modifiersField])) !== 0;
  }

  public static readTyped(params: JsonObject): string {
    const text = params[Resources.textField];
    if (!Object.isString(text))
      throw new Error(Resources.webViewTextUnreadable);
    return text;
  }

  public static readPressed(params: JsonObject): readonly IWebViewKeyEvent[] {
    const events = WebViewKeyInput.read(params);
    if (events.length === 0)
      throw new Error(Resources.webViewKeyUnreadable);
    return events;
  }

  public static endsStroke(events: readonly IWebViewKeyEvent[]): boolean {
    return events.some(t => t.type !== "keyDown");
  }

  public static readFrameInput(method: string, params: JsonObject): JsonObject {
    if (method === Resources.insertTextMethod)
      return { [Resources.textField]: WebViewKeyInput.readTyped(params) };
    WebViewKeyInput.readPressed(params);
    const number = params[Resources.keyNumberField] ?? 0;
    if (!Number.isInteger(number) || Number(number) < 0 || Number(number) > Resources.keyNumberLimit)
      throw new Error(Resources.webViewKeyNumberUnreadable);
    return WebViewKeyInput.readForFrame(params);
  }

  public static readForFrame(params: JsonObject): JsonObject {
    const fields = Object.fromEntries(Object.entries(params).filter(t => Resources.frameKeyFields.includes(t[0])));
    const isUntexted = params[Resources.typeField] === Resources.charType && WebViewKeyInput.readText(params[Resources.textField]).length === 0;
    return isUntexted ? { ...fields, [Resources.textField]: WebViewKeyInput.readText(params[Resources.keyField]) } : fields;
  }

  private static type(text: string, modifiers: readonly NonNullable<KeyboardInputEvent["modifiers"]>[number][]): IWebViewKeyEvent[] {
    return [...text].map(t => ({ type: "char", keyCode: t, modifiers }));
  }

  private static readText(value: unknown): string {
    return Object.isString(value) ? value : String.empty;
  }
}
