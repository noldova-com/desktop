/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { TerminalHostPlaceState } from "../enums/terminal-host-place-state.js";
import type { RuntimeDiscovery } from "./runtime-discovery.js";
import type { TerminalHostOptions } from "./terminal-host-options.js";

export class TerminalHostPlace {
  public readonly options: TerminalHostOptions;
  public readonly state: TerminalHostPlaceState;
  public readonly record: RuntimeDiscovery | null;

  public constructor(options: TerminalHostOptions, state: TerminalHostPlaceState, record: RuntimeDiscovery | null) {
    this.options = options;
    this.state = state;
    this.record = record;
  }
}
