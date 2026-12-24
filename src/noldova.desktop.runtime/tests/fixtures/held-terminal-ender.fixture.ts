/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import { ProcessSettings } from "../../src/models/process-settings.js";
import { ProcessClock } from "../../src/services/process/process-clock.js";
import { HeldTerminalEnder } from "../../src/services/terminal-host/held-terminal-ender.js";
import { RecordingProcessEnderFixture } from "./recording-process-ender.fixture.js";
import { TextOutputFixture } from "./text-output.fixture.js";

export class HeldTerminalEnderFixture {
  public static create(ender: RecordingProcessEnderFixture = new RecordingProcessEnderFixture(), platform: string = "win32",
    diagnostics: Writable = new TextOutputFixture()): HeldTerminalEnder {
    return new HeldTerminalEnder(platform, new ProcessSettings(300, 100, undefined, undefined, 20), ProcessClock.create(process.platform), diagnostics, ender);
  }
}
