/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IDiskSpace } from "@noldova/desktop.electron";

export class DiskSpaceFixture implements IDiskSpace {
  public readonly bsize: number = 4096;
  public readonly blocks: number = 256_000;
}
