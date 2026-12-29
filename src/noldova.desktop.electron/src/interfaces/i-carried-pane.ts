/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewPane } from "@noldova/desktop.protocol";

export interface ICarriedPane {
  readonly pane: WebViewPane;
  readonly accepted: ReadonlySet<string>;
}
