/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { cdp } from "vitest/browser";

export class MemoryFixture {
  public static async collectTwiceAsync(): Promise<void> {
    await new Promise(resolve => requestAnimationFrame(resolve));
    await cdp().send("HeapProfiler.collectGarbage");
    await cdp().send("HeapProfiler.collectGarbage");
  }
}
