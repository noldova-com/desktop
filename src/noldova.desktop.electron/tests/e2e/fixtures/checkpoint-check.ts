/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class CheckpointCheck {
  private static readonly TAKEN: RegExp = /\.(?:checkpointAsync|captureMainWindowAsync)\(/;
  private static readonly NAME: RegExp = /\.checkpointAsync\((["`])(.+?)\1/g;

  private readonly texts: ReadonlyMap<string, string>;
  private readonly reasons: ReadonlyMap<string, string>;

  public constructor(texts: ReadonlyMap<string, string>, reasons: ReadonlyMap<string, string>) {
    this.texts = texts;
    this.reasons = reasons;
  }

  public findMissing(): string[] {
    return [...this.texts].filter(([file, text]) => !CheckpointCheck.TAKEN.test(text) && !this.reasons.has(file)).map(([file]) => file);
  }

  public findOutdatedReasons(): string[] {
    return [...this.reasons.keys()].filter(t => {
      const text = this.texts.get(t);
      return Object.isUndefined(text) || CheckpointCheck.TAKEN.test(text);
    });
  }

  public findRepeatedNames(): string[] {
    const names = [...this.texts.values()].flatMap(t => [...t.matchAll(CheckpointCheck.NAME)].map(u => u[2] ?? String.empty));
    return [...new Set(names.filter((t, index) => names.indexOf(t) !== index))];
  }
}
