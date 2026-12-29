/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { installedElectron } from "../fixtures/installed-electron.fixture.ts";

export class ScreenUnreadableException extends installedElectron.ElectronException {
  public readonly contrast: number | null;

  public constructor(contrast: number | null) {
    super(`This computer can't run the test: a picture of the screen ${contrast === null ? "is empty" : `shows a contrast of ${contrast} of 255`} where a black and a white window meet. `
      + "Either the program that runs the tests has no Screen Recording permission, the screen is locked, or the place is outside the display.");

    this.contrast = contrast;
  }
}
