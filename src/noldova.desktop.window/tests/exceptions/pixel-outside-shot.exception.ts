/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { WindowException } from "../../src/app/exceptions/window.exception";

export class PixelOutsideShotException extends WindowException {
  public override readonly name: string = "PixelOutsideShotException";

  public constructor(column: number, row: number, width: number, height: number) {
    super(`The pixel at column ${column}, row ${row} lies outside the ${width} by ${height} shot.`);
  }
}
