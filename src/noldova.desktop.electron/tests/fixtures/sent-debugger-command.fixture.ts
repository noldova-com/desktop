/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class SentDebuggerCommand {
  public readonly method: string;
  public readonly params: object;

  public constructor(method: string, params: object) {
    this.method = method;
    this.params = params;
  }
}
