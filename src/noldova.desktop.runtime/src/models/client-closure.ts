/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ClientClosure {
  public readonly connection: number;
  public readonly window: number | null;
  public readonly windowKey: string | null;
  public readonly isForgotten: boolean;

  public constructor(connection: number, window: number | null, windowKey: string | null = null, isForgotten: boolean = false) {
    this.connection = connection;
    this.window = window;
    this.windowKey = windowKey;
    this.isForgotten = isForgotten;
  }
}
