/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";

import { TerminalLauncher } from "../../src/services/process/terminal-launcher.js";

export class TerminalLaunchFixture implements Disposable {
  public static readonly WAIT_LIMIT: number = 60_000;

  private readonly restore: () => void;

  public constructor() {
    const spawn = TerminalLauncher.spawn;
    const launch = mock.method(TerminalLauncher, "spawn", (...[library, file, args, options, platform, report]: Parameters<typeof spawn>) =>
      spawn(library, file, args, options, platform, report, TerminalLaunchFixture.WAIT_LIMIT, TerminalLaunchFixture.WAIT_LIMIT));
    this.restore = () => launch.mock.restore();
  }

  public [Symbol.dispose](): void {
    this.restore();
  }
}
