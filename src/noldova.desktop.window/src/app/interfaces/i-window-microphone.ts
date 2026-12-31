/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Signal } from "@angular/core";

import type { MicrophoneState } from "../enums/microphone-state.js";

export interface IWindowMicrophone {
  readonly state: Signal<MicrophoneState>;
  readonly loudness: Signal<number>;

  placeButton(button: HTMLElement): () => void;
  stop(): void;
}
