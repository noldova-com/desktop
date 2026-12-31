/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IMicrophoneListener {
  onOpened(): void;
  onSound(samples: Uint8Array): void;
  onFailed(reason: string): void;
}
