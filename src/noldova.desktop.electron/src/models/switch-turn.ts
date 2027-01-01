/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { OpenWindow } from "../services/open-window.js";

export class SwitchTurn {
  private readonly ending: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private readonly controller: AbortController = new AbortController();

  public readonly asker: OpenWindow;
  public readonly waitingFor: Set<OpenWindow> = new Set();
  public moduleIds: readonly string[] = [];
  public hasLateText: boolean = false;
  public isWriting: boolean = false;
  public isLeaving: boolean = false;
  public limit: NodeJS.Timeout | undefined;

  public constructor(asker: OpenWindow) {
    this.asker = asker;
  }

  public get over(): Promise<void> {
    return this.ending.promise;
  }

  public get signal(): AbortSignal {
    return this.controller.signal;
  }

  public get isOver(): boolean {
    return this.signal.aborted;
  }

  public end(): void {
    clearTimeout(this.limit);
    this.controller.abort();
    this.ending.resolve();
  }
}
