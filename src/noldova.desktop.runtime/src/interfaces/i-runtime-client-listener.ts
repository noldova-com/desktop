/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Event, Failure } from "@noldova/desktop.protocol";

import type { StartExplanation } from "../models/start-explanation.js";

export interface IRuntimeClientListener {
  onStartProgress?(description: string, elapsed: string, cancel?: () => void, explanation?: StartExplanation): void;

  onClosing?(isClosing: boolean): void;

  isLeaving?(): boolean;

  onEvent(event: Event): void;

  onDisconnected(failure: Failure | null): void;
}
