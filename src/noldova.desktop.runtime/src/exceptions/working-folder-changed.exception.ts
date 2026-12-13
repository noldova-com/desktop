/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import { ProcessStartException } from "./process-start.exception.js";

export class WorkingFolderChangedException extends ProcessStartException {
  public readonly program: string;
  public readonly workingFolder: string;
  public readonly expectedFolder: string;
  public readonly actualFolder: string;

  public constructor(program: string, workingFolder: string, expectedFolder: string, actualFolder: string) {
    super(Resources.formatWorkingFolderChanged(program, workingFolder, expectedFolder, actualFolder));

    this.program = program;
    this.workingFolder = workingFolder;
    this.expectedFolder = expectedFolder;
    this.actualFolder = actualFolder;
  }
}
