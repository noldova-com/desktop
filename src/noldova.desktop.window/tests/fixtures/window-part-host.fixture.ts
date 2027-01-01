/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type Provider, type WritableSignal, signal } from "@angular/core";

import type { ContributionMatch } from "../../src/app/models/contribution-match";
import type { Tab } from "../../src/app/models/layout/tab";
import type { ModuleFailure } from "../../src/app/models/module-failure";
import type { SearchSourceContribution } from "../../src/app/models/search-source-contribution";
import { WindowPartHostService } from "../../src/app/services/window-part-host.service";

export class WindowPartHostFixture {
  public readonly generation: WritableSignal<number> = signal(1);
  public readonly leaving: WritableSignal<readonly string[]> = signal([]);
  public readonly isContentMissing: WritableSignal<boolean> = signal(false);
  public readonly failures: WritableSignal<readonly ModuleFailure[]> = signal([]);
  public readonly contributions: Map<string, ContributionMatch> = new Map();
  public readonly revisions: WritableSignal<ReadonlyMap<string, number>> = signal(new Map());
  public readonly searchSources: WritableSignal<readonly SearchSourceContribution[]> = signal([]);
  public readonly placeholder: WritableSignal<ContributionMatch | null> = signal(null);

  public static provide(): Provider {
    return { provide: WindowPartHostService, useValue: new WindowPartHostFixture() };
  }

  public findContribution(tab: Tab): ContributionMatch | null {
    return this.contributions.get(tab.key) ?? null;
  }

  public holdModules(): void {
    return;
  }

  public findFailure(): ModuleFailure | null {
    return null;
  }

  public revisionOf(tab: Tab): number {
    return this.revisions().get(tab.key) ?? 0;
  }
}
