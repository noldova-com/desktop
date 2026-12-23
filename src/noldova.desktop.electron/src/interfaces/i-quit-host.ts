/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { StopPolicy } from "@noldova/desktop.protocol";

import type { QuitRefusal } from "../models/quit-refusal.js";
import type { IQuitPrompt } from "./i-quit-prompt.js";

export interface IQuitHost {
  isExiting(): boolean;
  keepsRunningWithoutWindows(): boolean;
  isLast(prompt: IQuitPrompt): boolean;
  askAllAsync(): Promise<QuitRefusal | null>;
  saveAllAsync(): Promise<QuitRefusal | null>;
  stopAsync(policy: StopPolicy): Promise<boolean>;
  findPromptAsync(): Promise<IQuitPrompt | null>;
  quit(): void;
  exit(): void;
}
