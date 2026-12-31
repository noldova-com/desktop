/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { LastingPseudoTerminalHost } from "./lasting-pseudo-terminal-host.js";
import type { LastingPseudoTerminalRecord } from "./lasting-pseudo-terminal-record.js";

export class LastingPseudoTerminals {
  public readonly host: LastingPseudoTerminalHost | null;
  public readonly records: readonly LastingPseudoTerminalRecord[];
  public readonly mayOthersRun: boolean;

  public constructor(host: LastingPseudoTerminalHost | null, records: readonly LastingPseudoTerminalRecord[], mayOthersRun: boolean) {
    this.host = host;
    this.records = records;
    this.mayOthersRun = mayOthersRun;
  }
}
