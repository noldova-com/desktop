/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { StopPolicy } from "@noldova/desktop.protocol";

import type { IQuitPrompt } from "./i-quit-prompt.js";
import type { IQuitRefusal } from "./i-quit-refusal.js";

export interface IQuitHost {
  isExiting(): boolean;
  keepsRunningWithoutWindows(): boolean;
  isLast(prompt: IQuitPrompt): boolean;
  askAllAsync(): Promise<IQuitRefusal | null>;
  saveAllAsync(): Promise<IQuitRefusal | null>;
  stopAsync(policy: StopPolicy): Promise<boolean>;
  findPromptAsync(): Promise<IQuitPrompt | null>;
  quit(): void;
  exit(): void;
}
