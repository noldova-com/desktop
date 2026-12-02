/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Skip } from "@noldova/context.testing";

export class PlatformFixture {
  public static exceptMac(): (value: Function) => void {
    return process.platform === "darwin" ? Skip("not on macOS, where the launcher starts no folder watch") : () => undefined;
  }
}
