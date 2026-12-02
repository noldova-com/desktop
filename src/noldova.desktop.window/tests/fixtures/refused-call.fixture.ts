/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WindowPartContext } from "../../src/app/models/window-part-context";

export class RefusedCallFixture {
  public readonly refused: string;
  public readonly call: (context: WindowPartContext) => unknown;
  public readonly message: string;

  public constructor(refused: string, call: (context: WindowPartContext) => unknown, message: string) {
    this.refused = refused;
    this.call = call;
    this.message = message;
  }
}
