/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IMainProcessLog } from "../interfaces/i-main-process-log.js";
import type { MainProcessLog } from "./main-process-log.js";

export class KeptMainProcessLog implements IMainProcessLog {
  private readonly log: MainProcessLog;

  public constructor(log: MainProcessLog) {
    this.log = log;
  }

  public write(text: string): void {
    this.log.writeKept(text);
  }

  public flush(): void {
    this.log.flush();
  }
}
