/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IChildProcessGoneDetails } from "../interfaces/i-child-process-gone-details.js";
import type { ICommandLineHost } from "../interfaces/i-command-line-host.js";
import { Resources } from "../resources.js";

export class GraphicsStarts {
  private readonly commandLine: ICommandLineHost;
  private readonly waitAsync: (milliseconds: number) => Promise<void>;
  private readonly giveUp: () => void;
  private failures: number = 0;

  public constructor(commandLine: ICommandLineHost, waitAsync: (milliseconds: number) => Promise<void>, giveUp: () => void) {
    this.commandLine = commandLine;
    this.waitAsync = waitAsync;
    this.giveUp = giveUp;
  }

  public note(details: IChildProcessGoneDetails): void {
    if (details.type !== Resources.graphicsProcessType || details.reason !== Resources.launchFailedReason)
      return;
    this.failures += 1;
    if (this.failures === 1) {
      this.commandLine.appendSwitch(Resources.unlimitedGraphicsCrashesSwitch);
      void this.waitAsync(Resources.graphicsStartWindow).then(() => this.restoreLimit());
    }
    if (this.failures === Resources.graphicsStartLimit)
      this.giveUp();
  }

  private restoreLimit(): void {
    if (this.failures >= Resources.graphicsStartLimit)
      return;
    this.failures = 0;
    this.commandLine.removeSwitch(Resources.unlimitedGraphicsCrashesSwitch);
  }
}
