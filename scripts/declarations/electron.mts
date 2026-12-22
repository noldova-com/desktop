/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type * as entry from "@noldova/desktop.electron";

export type Entries = [typeof entry];

export const requests: Pick<entry.IWebViewSession, "onRequestEnded"> = {
  onRequestEnded(listener) {
    listener(1, 2);
    listener(1, 2, true);
    listener(1, 2, false, true);
  }
};
