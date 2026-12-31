/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IPowerMonitorHost {
  on(event: "shutdown", listener: () => void): unknown;
  on(event: "lock-screen", listener: () => void): unknown;
  on(event: "suspend", listener: () => void): unknown;
}
