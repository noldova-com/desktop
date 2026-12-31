/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import "@noldova/context.core";

import type { IWindowOpenDetails } from "../interfaces/i-window-open-details.js";
import { WebViewKeptForm } from "../models/web-view-kept-form.js";
import { WebViewSentForm } from "../models/web-view-sent-form.js";
import { Resources } from "../resources.js";

export class WebViewSentForms {
  private readonly forms: Map<string, WebViewKeptForm> = new Map();

  public keep(details: IWindowOpenDetails, now: number, sendsForm: boolean = true): string | null {
    const form = sendsForm ? WebViewSentForms.readForm(details) : null;
    const loginUrl = details.loginUrl ?? null;
    if (Object.isNull(form) && Object.isNull(loginUrl))
      return null;
    this.endOld(now);
    const id = randomUUID();
    for (const oldest of [...this.forms.keys()].slice(0, Math.max(0, this.forms.size + 1 - Resources.newWindowRequestLimit)))
      this.forms.delete(oldest);
    this.forms.set(id, new WebViewKeptForm(details.url, form, loginUrl, now));
    return id;
  }

  public take(id: string, url: string, now: number): WebViewKeptForm | null {
    this.endOld(now);
    const kept = this.forms.get(id);
    if (kept?.address !== url)
      return null;
    this.forms.delete(id);
    return kept;
  }

  private static readForm({ url, postBody: body }: IWindowOpenDetails): WebViewSentForm | null {
    if (Object.isNullOrUndefined(body))
      return null;
    const parts = body.data.flatMap(t => t.type === Resources.rawDataType && !Object.isUndefined(t.bytes) ? [t.bytes] : []);
    if (parts.length !== body.data.length || parts.reduce((sum, t) => sum + t.byteLength, 0) > Resources.sentFormLimit)
      return null;
    return new WebViewSentForm(url, Object.isUndefined(body.boundary) ? body.contentType : Resources.formatFormBoundary(body.contentType, body.boundary), parts);
  }

  private endOld(now: number): void {
    for (const [id] of [...this.forms].filter(([, t]) => t.isOld(now)))
      this.forms.delete(id);
  }
}
