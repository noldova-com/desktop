/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";

import { Resources } from "../resources.js";

export class DailyLoss {
  public readonly text: string;
  public readonly pieces: readonly string[];
  public readonly id: string;

  public constructor(text: string) {
    this.text = text;
    const lines = text.split(Resources.lineSeparator).filter(t => t.length > 0);
    this.pieces = [...new Set(lines.map(t => DailyLoss.digest(t)))].sort();
    this.id = DailyLoss.digest(this.pieces.join(Resources.lineSeparator));
  }

  private static digest(value: string): string {
    return createHash(Resources.heldDigestAlgorithm).update(value).digest(Resources.hexEncoding);
  }
}
