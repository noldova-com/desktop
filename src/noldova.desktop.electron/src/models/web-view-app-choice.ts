/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { WebViewPermissionSetting, WebViewSiteApp } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";
import type { WebViewApp } from "./web-view-app.js";

export class WebViewAppChoice {
  public readonly choice: WebViewSiteApp;
  public readonly handler: string | null;

  public constructor(choice: WebViewSiteApp, handler: string | null) {
    this.choice = choice;
    this.handler = handler;
  }

  public get isKept(): boolean {
    return this.choice.setting === WebViewPermissionSetting.Block || (this.choice.setting === WebViewPermissionSetting.Allow && !Object.isNull(this.handler));
  }

  public static fromJson(value: JsonObject, path?: string): WebViewAppChoice {
    const { [Resources.handlerField]: handler, ...choice } = value;
    return new WebViewAppChoice(WebViewSiteApp.fromJson(choice, path), Object.isUndefined(handler) ? null : JsonReader.fromValue(value, path).readString(Resources.handlerField));
  }

  public isFor(app: WebViewApp): boolean {
    return this.choice.app === app.name && (this.handler === app.handler || (Object.isNull(this.handler) && this.choice.setting === WebViewPermissionSetting.Block));
  }

  public toJson(): JsonObject {
    return { ...this.choice.toJson(), ...Object.isNull(this.handler) ? {} : { [Resources.handlerField]: this.handler } };
  }
}
