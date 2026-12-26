/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewAction } from "@noldova/desktop.protocol";

import type { WebViewInputKind } from "../enums/web-view-input-kind.js";
import type { PageBox } from "../models/page-box.js";
import type { IWebViewDismissed } from "./i-web-view-dismissed.js";
import type { IWebViewLink } from "./i-web-view-link.js";

export interface IWebViewInput {
  readonly module: string;
  readonly view: string;
  readonly kind: WebViewInputKind;
  readonly dismissal?: IWebViewDismissed;
  readonly link?: IWebViewLink | null;
  readonly offersDebianPackage?: boolean;
  readonly box?: PageBox;
  readonly id?: number;
  readonly action?: WebViewAction | null;
}
