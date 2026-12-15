/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";
import type { WebViewVerdict } from "@noldova/desktop.protocol";

export class LateVerdict {
  public readonly connection: number;
  public readonly verdict: Promise<WebViewVerdict | JsonObject>;

  public constructor(connection: number, verdict: Promise<WebViewVerdict | JsonObject>) {
    this.connection = connection;
    this.verdict = verdict;
  }
}
