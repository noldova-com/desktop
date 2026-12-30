/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle } from "electron";

import type { WebViewToolsDock } from "@noldova/desktop.protocol";

import type { IDeveloperToolsFace } from "./i-developer-tools-face.js";

export interface IDeveloperToolsOptions {
  readonly dock: WebViewToolsDock;
  readonly bounds: Rectangle;
  readonly isMaximized: boolean;
  readonly title: string;
  readonly background: string | null;
  readonly faces: readonly IDeveloperToolsFace[];
  readonly signal: AbortSignal;
  readonly openLink: (address: string) => void;
}
