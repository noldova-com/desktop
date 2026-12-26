/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { FailedStep } from "../../models/processes/failed-step.ts";

export class OrderedSteps {
  public static async runAsync<T>(items: readonly T[], limit: number, runAsync: (item: T) => Promise<void>, finish: (item: T) => void): Promise<void> {
    const failures: FailedStep[] = [];
    const isDone = items.map(() => false);
    let next = 0;
    let reported = 0;
    const workAsync = async (): Promise<void> => {
      while (next < items.length && failures.length === 0) {
        const index = next++;
        try {
          await runAsync(items[index] as T);
          isDone[index] = true;
        }
        catch (error) {
          failures.push(new FailedStep(index, error));
        }
        for (; isDone[reported] === true; reported++)
          finish(items[reported] as T);
      }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, workAsync));
    const [first] = failures.sort((a, b) => a.index - b.index);
    if (!Object.isUndefined(first))
      throw first.error;
  }
}
