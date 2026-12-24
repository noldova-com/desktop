/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { installedElectron } from "../fixtures/installed-electron.fixture.ts";

export class ProcessIdInvalidException extends installedElectron.ElectronException {
  public readonly processId: number;

  public constructor(processId: number) {
    super(`${processId} is not the id of a program that a test started.`);

    this.processId = processId;
  }
}
