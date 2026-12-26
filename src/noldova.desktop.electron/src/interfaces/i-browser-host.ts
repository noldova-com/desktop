/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IBrowserHost {
  readonly moduleId: string;
  listen(receive: (address: string) => void): void;
  defaultsAsync(ask: boolean, log: (message: string) => void): Promise<readonly (boolean | null)[]>;
}
