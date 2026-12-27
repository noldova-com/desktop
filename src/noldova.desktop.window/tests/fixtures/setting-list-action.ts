/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";

export class SettingListAction {
  public readonly name: string;
  public readonly original: string | null;
  public readonly text: string | null;

  public constructor(name: string, original: string | null = null, text: string | null = null) {
    this.name = name;
    this.original = original;
    this.text = text;
  }

  public allows(before: readonly string[], after: readonly string[]): boolean {
    const text = Object.isNull(this.text) ? [] : [this.text];
    if (Object.isNull(this.original))
      return this.name === "add" && SettingListAction.areSame([...before, ...text], after);
    return before.some((t, index) => t === this.original && SettingListAction.areSame([...before.slice(0, index), ...text, ...before.slice(index + 1)], after));
  }

  private static areSame(one: readonly string[], other: readonly string[]): boolean {
    return one.length === other.length && one.every((t, index) => t === other[index]);
  }
}
