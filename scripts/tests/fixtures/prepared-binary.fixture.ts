/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { DevelopmentBinary } from "../../../src/noldova.desktop.build/src/services/desktop/development-binary.ts";

export class PreparedBinaryFixture extends DevelopmentBinary {
  public program: string = String.empty;
  public prepared: number = 0;

  public override prepareAsync(): Promise<string> {
    this.prepared += 1;
    return Promise.resolve(this.program);
  }
}
