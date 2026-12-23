/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class SpellingCheckFixture {
  public static readonly SETTLED: string = "new Promise(resolve => requestIdleCallback(() => requestIdleCallback(() => resolve(true))))";
}
