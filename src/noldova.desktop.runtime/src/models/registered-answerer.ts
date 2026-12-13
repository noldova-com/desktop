/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IModuleLog } from "../interfaces/i-module-log.js";
import type { IPermissionAnswerer } from "../interfaces/i-permission-answerer.js";

export class RegisteredAnswerer {
  public readonly answerer: IPermissionAnswerer;
  public readonly log: IModuleLog;
  public readonly supportsPersonOnly: boolean;

  public constructor(answerer: IPermissionAnswerer, log: IModuleLog) {
    this.answerer = answerer;
    this.log = log;
    this.supportsPersonOnly = answerer.supportsPersonOnly === true;
  }
}
