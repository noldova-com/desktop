/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IDownloadHost } from "./i-download-host.js";
import type { IPermissionHost } from "./i-permission-host.js";
import type { ISpellCheckHost } from "./i-spell-check-host.js";

export interface ISessionHost {
  readonly defaultSession: IDownloadHost & IPermissionHost & ISpellCheckHost;
}
