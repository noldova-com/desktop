/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IMicrophoneReceiver {
  onStarted(window: number): void;
  onSound(samples: Int16Array): void;
  onEnded(): void;
}
