/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { isSignal } from "@angular/core";

import "@noldova/context.core";

import type { WindowPartContext } from "../../src/app/models/window-part-context";
import { MemoryFixture } from "./memory.fixture";
import type { WindowPartContextHostFixture } from "./window-part-context-host.fixture";

export class HeldStopsFixture implements ProxyHandler<WindowPartContextHostFixture> {
  private readonly followed: WeakRef<() => void>[] = [];
  private stopCount: number = 0;

  public get stopped(): number {
    return this.stopCount;
  }

  public async countHeldAsync(): Promise<number> {
    await MemoryFixture.collectTwiceAsync();
    return this.followed.filter(t => !Object.isUndefined(t.deref())).length;
  }

  public follow(action: () => void): () => void {
    const followed = (): void => {
      this.stopCount += 1;
      action();
    };
    this.followed.push(new WeakRef(followed));
    return followed;
  }

  public registerAndStopTwice(part: WindowPartContext, register: (part: WindowPartContext) => () => void): void {
    const stop = register(part);
    stop();
    stop();
  }

  public get(host: WindowPartContextHostFixture, name: string | symbol): unknown {
    const member: unknown = Reflect.get(host, name);
    if (!Object.isFunction(member) || isSignal(member))
      return member;
    return (...values: readonly unknown[]): unknown => {
      const answer: unknown = Reflect.apply(member, host, values);
      return Object.isFunction(answer) && !isSignal(answer) ? this.follow(() => Reflect.apply(answer, undefined, [])) : answer;
    };
  }
}
