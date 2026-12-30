/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewSavedSession } from "../models/web-view-saved-session.js";

export interface IWebViewSessionRead {
  readonly session: WebViewSavedSession;
  readonly holdsPage: boolean;
  readonly mark: string;
}
