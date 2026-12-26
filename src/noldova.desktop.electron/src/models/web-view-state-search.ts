/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../resources.js";
import { WebViewSessionRemoval } from "./web-view-session-removal.js";

export class WebViewStateSearch {
  private readonly marks: Map<string, Buffer> = new Map();
  private searched: ReadonlyMap<string, number | null> = new Map();

  public constructor(marks: readonly Buffer[] = []) {
    this.add(marks);
  }

  public add(marks: readonly Buffer[]): void {
    for (const mark of marks)
      this.marks.set(mark.toString(Resources.latin1Encoding), mark);
  }

  public find(states: readonly string[]): ReadonlySet<string> {
    if (this.marks.size === 0)
      return new Set();
    const marks = [...this.marks.values()];
    this.searched = new Map(states.map(t => [t, this.holds(t, marks) ? null : marks.length]));
    return new Set(states.filter(t => Object.isNull(this.searched.get(t))));
  }

  private holds(text: string, marks: readonly Buffer[]): boolean {
    const count = this.searched.get(text);
    if (Object.isNull(count))
      return true;
    const rest = marks.slice(count);
    if (rest.length === 0)
      return false;
    const state = WebViewSessionRemoval.withoutCase(Buffer.from(text, Resources.base64Encoding));
    return rest.some(t => state.includes(t));
  }
}
