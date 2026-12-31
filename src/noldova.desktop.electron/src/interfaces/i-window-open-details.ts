/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWindowOpenBody } from "./i-window-open-body.js";

export interface IWindowOpenDetails {
  readonly url: string;
  readonly loginUrl?: string;
  readonly referrer: { readonly url: string };
  readonly disposition?: string;
  readonly features?: string;
  readonly postBody?: IWindowOpenBody | null;
}
