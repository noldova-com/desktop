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

  public keep(details: IWindowOpenDetails, now: number): string | null {
    const body = details.postBody;
    if (Object.isNullOrUndefined(body))
      return null;
    const parts = body.data.flatMap(t => t.type === Resources.rawDataType && !Object.isUndefined(t.bytes) ? [t.bytes] : []);
    if (parts.length !== body.data.length || parts.reduce((sum, t) => sum + t.byteLength, 0) > Resources.sentFormLimit)
      return null;
    this.endOld(now);
    const id = randomUUID();
    const type = Object.isUndefined(body.boundary) ? body.contentType : Resources.formatFormBoundary(body.contentType, body.boundary);
    for (const oldest of [...this.forms.keys()].slice(0, Math.max(0, this.forms.size + 1 - Resources.newWindowRequestLimit)))
      this.forms.delete(oldest);
    this.forms.set(id, new WebViewKeptForm(new WebViewSentForm(details.url, type, parts), now));
    return id;
  }

  public take(id: string, url: string, now: number): WebViewSentForm | null {
    this.endOld(now);
    const form = this.forms.get(id)?.form;
    if (form?.address !== url)
      return null;
    this.forms.delete(id);
    return form;
  }

  private endOld(now: number): void {
    for (const [id] of [...this.forms].filter(([, t]) => t.isOld(now)))
      this.forms.delete(id);
  }
}
