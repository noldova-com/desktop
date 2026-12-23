/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IRestoreSource {
  protectAsync(backup: string): Promise<void>;

  requireSpaceAsync(backup: string): Promise<void>;

  fillAsync(backup: string, copy: string, origin: string): Promise<void>;

  checkAsync(file: string): Promise<void>;

  releaseAsync(backup: string): Promise<void>;
}
