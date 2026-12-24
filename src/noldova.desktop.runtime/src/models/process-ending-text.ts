/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { inspect } from "node:util";

import "@noldova/context.core";

import { Resources } from "../resources.js";
import type { ProcessEnding } from "./process-ending.js";

export class ProcessEndingText {
  public static list(ending: ProcessEnding, forced: string): readonly string[] {
    if (!Object.isUndefined(ending.failure))
      return [inspect(ending.failure)];
    return [
      ...ending.forced.length > 0 ? [forced] : [],
      ...ending.remaining.length > 0 ? [Resources.formatProcessesRemaining(ending.remaining)] : [],
      ...ending.left.length > 0 ? [ProcessEndingText.describeLeft(ending)] : [],
      ...Object.isUndefined(ending.jobFailure) ? [] : [Resources.formatJobsNotHungUp(inspect(ending.jobFailure))]
    ];
  }

  private static describeLeft(ending: ProcessEnding): string {
    const record = ending.record;
    return Object.isNull(record.isTerminal) && [...ending.forced, ...ending.remaining].includes(record.processId)
      ? Resources.formatProcessesOfEarlierVersionLeft(ending.left)
      : Resources.formatProcessesLeft(ending.left);
  }
}
