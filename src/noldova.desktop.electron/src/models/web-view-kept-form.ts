/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import type { WebViewSentForm } from "./web-view-sent-form.js";

export class WebViewKeptForm {
  private readonly keptAt: number;

  public readonly address: string;
  public readonly form: WebViewSentForm | null;
  public readonly loginUrl: string | null;

  public constructor(address: string, form: WebViewSentForm | null, loginUrl: string | null, keptAt: number) {
    this.address = address;
    this.form = form;
    this.loginUrl = loginUrl;
    this.keptAt = keptAt;
  }

  public isOld(now: number): boolean {
    return now - this.keptAt > Resources.sentFormMilliseconds;
  }
}
