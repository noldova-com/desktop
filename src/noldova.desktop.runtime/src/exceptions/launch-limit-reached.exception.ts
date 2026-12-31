/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { LeftoverRuntime } from "../models/leftover-runtime.js";
import { Resources } from "../resources.js";
import { LaunchException } from "./launch.exception.js";

export class LaunchLimitReachedException extends LaunchException {
  public readonly milliseconds: number;
  public readonly leftover: LeftoverRuntime | null;

  public constructor(milliseconds: number, leftover: LeftoverRuntime | null = null) {
    super(Resources.formatLaunchLimitReached(milliseconds));

    this.milliseconds = milliseconds;
    this.leftover = leftover;
  }
}
