/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { installedElectron } from "../fixtures/installed-electron.fixture.ts";

export class CertificateNotMadeException extends installedElectron.ElectronException {
  public constructor(reason: string) {
    super(`The test makes its certificate with the openssl command line, which must be on this machine's PATH: ${reason}`);
  }
}
