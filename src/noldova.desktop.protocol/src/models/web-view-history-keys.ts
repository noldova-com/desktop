/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { WebViewAction } from "../enums/web-view-action.js";
import type { IKeyStroke } from "../interfaces/i-key-stroke.js";
import { Resources } from "../resources.js";
import { KeyChord } from "./key-chord.js";

export class WebViewHistoryKeys {
  private static readonly ACTIONS: readonly WebViewAction[] = [WebViewAction.Back, WebViewAction.Forward];

  public static keysOn(platform: string): readonly KeyChord[] {
    return (platform === Resources.macPlatform ? Resources.macWebViewHistoryKeys : Resources.webViewHistoryKeys).map(t => KeyChord.parse(t));
  }

  public static find(stroke: IKeyStroke, platform: string): WebViewAction | null {
    return WebViewHistoryKeys.ACTIONS[WebViewHistoryKeys.keysOn(platform).findIndex(t => t.matches(stroke, platform))] ?? null;
  }
}
