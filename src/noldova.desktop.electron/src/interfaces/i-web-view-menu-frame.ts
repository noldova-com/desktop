/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewMenuFrame {
  readonly processId: number;
  readonly routingId: number;
  readonly detached: boolean;
  readonly parent: IWebViewMenuFrame | null;
  isDestroyed(): boolean;
  executeJavaScript(code: string): Promise<unknown>;
}
