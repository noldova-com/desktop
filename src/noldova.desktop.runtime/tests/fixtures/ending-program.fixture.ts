/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IEndingProgram } from "../../src/interfaces/i-ending-program.js";

export class EndingProgramFixture implements IEndingProgram {
  private readonly resources: readonly string[];
  private flushed: (() => void) | null = null;

  public readonly pid: number = 4242;
  public readonly exitCode: number = 1;
  public readonly actions: string[] = [];
  public readonly stderr: IEndingProgram["stderr"] = {
    write: (line: string, ...rest: unknown[]): boolean => {
      this.actions.push(line);
      const callback = rest.at(-1);
      this.flushed = Object.isFunction(callback) ? () => void callback() : null;
      return true;
    }
  };

  public constructor(resources: readonly string[]) {
    this.resources = resources;
  }

  public flush(): void {
    this.flushed?.();
  }

  public getActiveResourcesInfo(): string[] {
    return [...this.resources];
  }

  public exit(): void {
    this.actions.push("exit");
  }

  public kill(processId: number, signal: NodeJS.Signals): void {
    this.actions.push(`kill ${processId} ${signal}`);
  }
}
