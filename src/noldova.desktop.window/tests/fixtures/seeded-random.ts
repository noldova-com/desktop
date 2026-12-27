/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { DomFixture } from "./dom.fixture";

export class SeededRandom {
  private state: number;

  public constructor(seed: number) {
    this.state = seed;
  }

  public below(limit: number): number {
    this.state = (this.state * 48271) % 2147483647;
    return this.state % limit;
  }

  public pick<T>(values: readonly T[]): T {
    return DomFixture.present(values[this.below(values.length)]);
  }
}
