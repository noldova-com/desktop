/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Socket } from "node:net";

export interface IRuntimePeerCheck {
  accept(socket: Socket): void;
  isRuntimeAsync(socket: Socket): Promise<boolean>;
}
