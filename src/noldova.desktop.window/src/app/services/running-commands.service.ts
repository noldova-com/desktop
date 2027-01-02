/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable } from "@angular/core";

import "@noldova/context.core";

@Injectable({ providedIn: "root" })
export class RunningCommandsService {
  private readonly running: Map<Promise<unknown>, string> = new Map();

  public track<T>(moduleId: string, command: Promise<T>): Promise<T> {
    const ended = (): void => void this.running.delete(command);
    this.running.set(command, moduleId);
    command.then(ended, ended);
    return command;
  }

  public has(moduleId: string): boolean {
    return [...this.running.values()].includes(moduleId);
  }

  public async settleAsync(moduleId: string): Promise<void> {
    await Promise.allSettled([...this.running].filter(([, owner]) => owner === moduleId).map(([command]) => command));
  }
}
