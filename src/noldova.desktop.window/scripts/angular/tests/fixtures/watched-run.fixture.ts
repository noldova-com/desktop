/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IReportedHook } from "../../interfaces/i-reported-hook.ts";
import type { IReportedModule } from "../../interfaces/i-reported-module.ts";
import type { IReportedTest } from "../../interfaces/i-reported-test.ts";
import type { IVitestProject } from "../../interfaces/i-vitest-project.ts";
import { TestHangGuard } from "../../test-hang-guard.ts";

export class WatchedRunFixture {
  public readonly guard: TestHangGuard;
  public readonly reporters: unknown[];
  public readonly errors: string[];
  public readonly codes: number[];

  public constructor(files: number = 2, projects: readonly IVitestProject[] = []) {
    const reporters: unknown[] = [];
    const errors: string[] = [];
    const codes: number[] = [];
    this.reporters = reporters;
    this.errors = errors;
    this.codes = codes;
    this.guard = new TestHangGuard(TestHangGuard.LIMIT_MILLISECONDS, code => codes.push(code));
    this.guard.configureVitest({ vitest: { config: { reporters }, logger: { error: message => errors.push(message) }, projects } });
    this.guard.onTestRunStart(Array.from({ length: files }, (_, i) => `tests/${String(i)}.spec.ts`));
  }

  public get ends(): number {
    return this.codes.length;
  }

  public static file(relativeModuleId: string): IReportedModule {
    return { relativeModuleId };
  }

  public static test(name: string, fullName: string): IReportedTest {
    return { module: WatchedRunFixture.file(name), fullName };
  }

  public static hook(name: string, entity: IReportedHook["entity"]): IReportedHook {
    return { name, entity };
  }
}
