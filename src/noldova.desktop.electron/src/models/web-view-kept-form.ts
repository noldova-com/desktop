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

  public readonly form: WebViewSentForm;

  public constructor(form: WebViewSentForm, keptAt: number) {
    this.form = form;
    this.keptAt = keptAt;
  }

  public isOld(now: number): boolean {
    return now - this.keptAt > Resources.sentFormMilliseconds;
  }
}
