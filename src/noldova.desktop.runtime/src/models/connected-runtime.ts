/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { UpdateProcess } from "@noldova/desktop.protocol";

export class ConnectedRuntime {
  public readonly process: UpdateProcess;
  public readonly token: string;
  public readonly ownership: string;

  public constructor(process: UpdateProcess, token: string, ownership: string) {
    this.process = process;
    this.token = token;
    this.ownership = ownership;
  }
}
