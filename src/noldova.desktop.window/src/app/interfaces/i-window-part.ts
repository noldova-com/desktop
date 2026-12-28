/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ContentPadding } from "../enums/content-padding.js";
import type { IWindowPartContext } from "./i-window-part-context.js";

export interface IWindowPart {
  defaultBrowserChanged?(http: boolean | null, https: boolean | null, askAsync: () => Promise<void>): void;

  openBrowserLink?(address: string, isStartup?: boolean, instance?: string): void;

  readonly moduleId: string;
  readonly padding?: ContentPadding;

  activateAsync(context: IWindowPartContext): Promise<void>;
  reconnectAsync(): Promise<boolean>;
  deactivateAsync(): Promise<void>;
}
