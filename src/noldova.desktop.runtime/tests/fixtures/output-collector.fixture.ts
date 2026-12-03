/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

class OutputWaiter {
  public readonly expected: string;
  public readonly resolve: () => void;

  public constructor(expected: string, resolve: () => void) {
    this.expected = expected;
    this.resolve = resolve;
  }
}

export class OutputCollectorFixture {
  private readonly waiters: OutputWaiter[] = [];
  private collected: string = String.empty;

  public constructor(subscribe: (listener: (data: string) => void) => unknown) {
    subscribe(data => this.receive(data));
  }

  public get text(): string {
    return this.collected;
  }

  public waitForAsync(expected: string): Promise<void> {
    if (this.collected.includes(expected))
      return Promise.resolve();
    return new Promise<void>(resolve => this.waiters.push(new OutputWaiter(expected, resolve)));
  }

  private receive(data: string): void {
    this.collected += data;
    for (const waiter of this.waiters.filter(t => this.collected.includes(t.expected))) {
      this.waiters.splice(this.waiters.indexOf(waiter), 1);
      waiter.resolve();
    }
  }
}
