/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { UiWorkflowBuild } from "./ui-workflow-build.ts";
import { UiWorkflowsResources } from "./ui-workflows.resources.ts";

export class UiWorkflowShard {
  public readonly part: number;
  public readonly count: number;

  private constructor(part: number, count: number) {
    this.part = part;
    this.count = count;
  }

  public static find(playwrightArguments: readonly string[]): UiWorkflowShard | null {
    const [option, ...others] = playwrightArguments;
    const match = others.length === 0 ? UiWorkflowsResources.shardPattern.exec(option ?? String.empty) : null;
    if (Object.isNull(match))
      return null;
    const shard = new UiWorkflowShard(Number(match[1]), Number(match[2]));
    return shard.part <= shard.count ? shard : null;
  }

  public choose(specs: readonly string[], seconds: ReadonlyMap<string, number>, builds: readonly UiWorkflowBuild[]): readonly string[] {
    const weights = new Map(specs.map(t => [t, UiWorkflowShard.weigh(t, seconds, builds)]));
    const parts = Array.from({ length: this.count }, () => new Array<string>());
    const totals = parts.map(() => 0);
    for (const [spec, weight] of [...weights].sort(([a, first], [b, second]) => second - first || (a < b ? -1 : 1))) {
      const lightest = totals.indexOf(Math.min(...totals));
      totals[lightest] = (totals[lightest] ?? 0) + weight;
      parts[lightest]?.push(spec);
    }
    return (parts[this.part - 1] ?? []).toSorted();
  }

  private static weigh(spec: string, seconds: ReadonlyMap<string, number>, builds: readonly UiWorkflowBuild[]): number {
    return (seconds.get(spec) ?? UiWorkflowsResources.otherSpecSeconds) + builds.filter(t => t.spec === spec).length * UiWorkflowsResources.variantBuildSeconds;
  }
}
