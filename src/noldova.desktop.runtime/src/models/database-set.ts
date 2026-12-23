/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../resources.js";

export class DatabaseSet {
  public static readonly none: DatabaseSet = new DatabaseSet(new Map());

  private readonly prints: ReadonlyMap<string, string>;

  public constructor(prints: ReadonlyMap<string, string>) {
    this.prints = new Map(prints);
  }

  public static ofDatabase(print: string | null): DatabaseSet {
    return Object.isNull(print) ? DatabaseSet.none : new DatabaseSet(new Map([[String.empty, print]]));
  }

  public static parse(text: string): DatabaseSet {
    const prints = new Map<string, string>();
    for (const [index, print] of text.split(Resources.databaseSetSeparator).entries())
      if (print.length > 0)
        prints.set(String(Resources.databaseFileSuffixes[index]), print);
    return new DatabaseSet(prints);
  }

  public get isEmpty(): boolean {
    return this.prints.size === 0;
  }

  public get hasDatabase(): boolean {
    return this.prints.has(String.empty);
  }

  public find(suffix: string): string | null {
    return this.prints.get(suffix) ?? null;
  }

  public without(...known: readonly DatabaseSet[]): DatabaseSet {
    return new DatabaseSet(new Map([...this.prints].filter(([suffix, print]) => known.every(t => t.find(suffix) !== print))));
  }

  public isWithin(...places: readonly DatabaseSet[]): boolean {
    return this.without(...places).isEmpty;
  }

  public equals(other: DatabaseSet): boolean {
    return this.isWithin(other) && other.isWithin(this);
  }

  public toString(): string {
    return Resources.databaseFileSuffixes.map(t => this.find(t) ?? String.empty).join(Resources.databaseSetSeparator);
  }
}
