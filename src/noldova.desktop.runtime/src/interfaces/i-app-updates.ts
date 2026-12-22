/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IAppUpdates {
  readonly isPreparing: boolean;

  onChanged(listener: () => void): () => void;
}
