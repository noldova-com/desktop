/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";

export interface ILayoutHandover {
  readonly giver: string;
  readonly rest: JsonObject;
  readonly taker: string;
  readonly layout: JsonObject;
  readonly isReadyAsync: () => Promise<boolean>;
  readonly canStillMove: () => boolean;
}
