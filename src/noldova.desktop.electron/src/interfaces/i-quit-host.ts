/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { StopPolicy } from "@noldova/desktop.protocol";

import type { StopResult } from "../enums/stop-result.js";
import type { QuitRefusal } from "../models/quit-refusal.js";
import type { QuitWatch } from "../services/quit-watch.js";
import type { IQuitPrompt } from "./i-quit-prompt.js";

export interface IQuitHost {
  isExiting(): boolean;
  keepsRunningWithoutWindows(): boolean;
  isLast(prompt: IQuitPrompt): boolean;
  askAllAsync(): Promise<QuitRefusal | null>;
  saveAllAsync(): Promise<QuitRefusal | null>;
  keepTextsAsync(): Promise<QuitRefusal | null>;
  keepTextsNowAsync(): Promise<void>;
  losesNewText(): boolean;
  stopAsync(policy: StopPolicy, withdrawn: AbortSignal, ended: AbortSignal): Promise<StopResult>;
  stay(): void;
  findPromptAsync(): Promise<IQuitPrompt | null>;
  quit(): void;
  exit(): void;
  exitNowAsync(): Promise<void>;
  watch(prompt: IQuitPrompt | null): QuitWatch;
}
