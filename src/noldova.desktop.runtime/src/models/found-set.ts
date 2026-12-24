/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import { DatabaseSet } from "./database-set.js";

export class FoundSet {
  public readonly place: string;
  public readonly sources: readonly string[];
  public readonly files: DatabaseSet;

  public constructor(place: string, sources: readonly string[], files: DatabaseSet) {
    this.place = place;
    this.sources = [...sources];
    this.files = files;
  }

  public static parse(text: string): FoundSet {
    const [place, sources, files] = text.split(Resources.foundSetSeparator);
    return new FoundSet(String(place), String(sources).split(Resources.placeSeparator), DatabaseSet.parse(String(files)));
  }

  public toString(): string {
    return [this.place, this.sources.join(Resources.placeSeparator), this.files].join(Resources.foundSetSeparator);
  }
}
