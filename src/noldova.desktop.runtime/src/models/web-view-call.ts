/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonValue } from "@noldova/context.json";

export class WebViewCall {
  public readonly connection: number;
  public readonly wait: PromiseWithResolvers<JsonValue>;

  public constructor(connection: number, wait: PromiseWithResolvers<JsonValue>) {
    this.connection = connection;
    this.wait = wait;
  }
}
