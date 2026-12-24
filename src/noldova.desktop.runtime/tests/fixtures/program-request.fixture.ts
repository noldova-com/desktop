/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ProcessRequest } from "@noldova/desktop.runtime";

import { ProgramFixture } from "./program.fixture.js";

export class ProgramRequestFixture {
  public static create(workingFolder: string, launchArguments: readonly string[], signal?: AbortSignal, program: string = process.execPath): ProcessRequest {
    return new ProcessRequest(program, [ProgramFixture.file, ...launchArguments], workingFolder, {}, [], signal);
  }
}
