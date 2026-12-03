/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IProjectBrowser } from "./i-project-browser.ts";

export interface IVitestProject {
  readonly name: string;
  readonly browser?: IProjectBrowser | undefined;
}
