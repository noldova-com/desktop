/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle, WindowOpenHandlerResponse } from "electron";

export interface IWindowLayer {
  readonly opening: WindowOpenHandlerResponse;

  onReleased(listener: () => void): void;
  show(bounds: Rectangle): void;
  hide(): void;
  focus(): void;
  close(): void;
}
