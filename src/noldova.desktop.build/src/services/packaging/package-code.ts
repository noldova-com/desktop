/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { CodePointComparer } from "@noldova/context.text";

import { Resources } from "../../resources.ts";

export class PackageCode {
  private readonly texts: ReadonlyMap<string, string>;
  private readonly imports: ReadonlyMap<string, readonly string[]>;
  private readonly exported: readonly string[];

  public constructor(texts: ReadonlyMap<string, string>, imports: ReadonlyMap<string, readonly string[]>, exported: readonly string[]) {
    this.texts = texts;
    this.imports = imports;
    this.exported = exported;
  }

  public listEmpty(): readonly string[] {
    return [...this.texts].filter(([, text]) => text.replaceAll(Resources.codeCommentPattern, String.empty).trim() === Resources.emptyModuleText).map(([file]) => file);
  }

  public listEntries(): readonly string[] {
    const empty = new Set(this.listEmpty());
    const entries = new Set([...this.exported, ...[...this.texts].filter(([file, text]) => this.isReachedByPath(file, text)).map(([file]) => file)]);
    const reached = this.reach(entries);
    for (;;) {
      const rest = [...this.texts.keys()].filter(t => !reached.has(t) && !empty.has(t) && this.importsOf(t).length > 0);
      const [first] = rest;
      if (Object.isUndefined(first))
        return [...entries].filter(t => this.exported.includes(t) || this.importsOf(t).length > 0 || this.isImported(t, empty)).sort((left, right) => CodePointComparer.compare(left, right));
      const root = rest.find(t => !rest.some(u => u !== t && this.importsOf(u).includes(t))) ?? first;
      entries.add(root);
      this.reach([root]).forEach(t => reached.add(t));
    }
  }

  public reach(entries: Iterable<string>): Set<string> {
    const reached = new Set<string>();
    const waiting = [...entries];
    for (let file = waiting.pop(); !Object.isUndefined(file); file = waiting.pop())
      if (!reached.has(file)) {
        reached.add(file);
        waiting.push(...this.importsOf(file));
      }
    return reached;
  }

  private importsOf(file: string): readonly string[] {
    return this.imports.get(file) ?? [];
  }

  private isImported(file: string, empty: ReadonlySet<string>): boolean {
    return [...this.imports].some(([from, imports]) => !empty.has(from) && imports.includes(file));
  }

  private isReachedByPath(file: string, text: string): boolean {
    if (Resources.moduleAddressPattern.test(text))
      return true;
    const name = Resources.formatNamedFilePattern(file);
    return [...this.texts.values()].some(t => name.test(t.replaceAll(Resources.importSpecifierPattern, String.empty)));
  }
}
