/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ModuleStatus } from "@noldova/desktop.protocol";

import { Resources } from "../../../resources.js";
import { ContributionGroup } from "./contribution-group.js";
import { ContributionRow } from "./contribution-row.js";
import { ModuleReference } from "./module-reference.js";

export class ModuleOverview {
  public readonly modules: readonly ModuleStatus[];

  public constructor(modules: readonly ModuleStatus[]) {
    this.modules = [...modules];
  }

  public select(id: string | null): ModuleStatus | null {
    return this.modules.find(t => t.id === id) ?? this.modules[0] ?? null;
  }

  public listDependencies(module: ModuleStatus): readonly ModuleReference[] {
    return module.dependencies.map(t => this.refer(t));
  }

  public listOptionalDependencies(module: ModuleStatus): readonly ModuleReference[] {
    return module.optionalDependencies.map(t => this.refer(t));
  }

  public listDependents(module: ModuleStatus): readonly ModuleReference[] {
    return this.modules.filter(t => t.dependencies.includes(module.id)).map(t => new ModuleReference(t.id, t));
  }

  public findBlocker(module: ModuleStatus): ModuleReference | null {
    return Object.isNull(module.blockedBy) ? null : this.refer(module.blockedBy);
  }

  public static listContributions(module: ModuleStatus, hiddenSettings: ReadonlySet<string>, titleOf: (kind: string, name: string) => string | null): readonly ContributionGroup[] {
    const isShown = (kind: string, name: string): boolean => kind !== Resources.settingsKind || !hiddenSettings.has(name);
    return Resources.moduleContributionKinds
      .map(([kind, title]) => new ContributionGroup(kind, title, module.listContributions(kind).filter(t => isShown(kind, t)).map(t => new ContributionRow(t, titleOf(kind, t)))))
      .filter(t => t.rows.length > 0);
  }

  private refer(id: string): ModuleReference {
    return new ModuleReference(id, this.modules.find(t => t.id === id) ?? null);
  }
}
