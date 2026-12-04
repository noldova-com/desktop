/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ExceptionOptions } from "@noldova/context.exceptions";

import { Resources } from "../resources.js";
import { UpdateHandoffException } from "./update-handoff.exception.js";

export class UpdateNotAuthorizedException extends UpdateHandoffException {
  public constructor(website: string | null = null, options?: ExceptionOptions) {
    super(Resources.formatUpdateNotAuthorized(website), options);
  }
}
