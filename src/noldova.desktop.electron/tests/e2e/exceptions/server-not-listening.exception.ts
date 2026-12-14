/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { installedElectron } from "../fixtures/installed-electron.fixture.ts";

export class ServerNotListeningException extends installedElectron.ElectronException {
  public constructor() {
    super("The test server is not listening on a port.");
  }
}
