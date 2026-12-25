/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import type { WebViewBoxKind } from "../enums/web-view-box-kind.js";
import type { IWebViewBoxRequest } from "../interfaces/i-web-view-box-request.js";
import { Resources } from "../resources.js";

export class WebViewBox {
  public readonly id: number;
  public readonly kind: WebViewBoxKind;
  public readonly host: string | null;
  public readonly text: string;
  public readonly preset: string;
  public readonly offersStop: boolean;

  public constructor(id: number, request: IWebViewBoxRequest, pageOrigin: string | null, offersStop: boolean) {
    this.id = id;
    this.kind = request.kind;
    this.host = WebViewBox.hostOf(pageOrigin);
    this.text = request.text;
    this.preset = request.preset.slice(0, Resources.webViewBoxPresetLimit);
    this.offersStop = offersStop;
  }

  public toJson(): JsonObject {
    return {
      [Resources.idField]: this.id, [Resources.kindField]: this.kind, [Resources.hostField]: this.host, [Resources.textField]: this.text,
      [Resources.presetField]: this.preset, [Resources.offersStopField]: this.offersStop
    };
  }

  private static hostOf(origin: string | null): string | null {
    const host = Object.isNull(origin) ? String.empty : URL.parse(origin)?.host ?? String.empty;
    return host.length === 0 ? null : host;
  }
}
