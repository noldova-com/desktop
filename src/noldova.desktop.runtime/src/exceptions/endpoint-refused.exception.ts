/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import { RuntimeException } from "./runtime.exception.js";

export class EndpointRefusedException extends RuntimeException {
  public readonly endpoint: string;

  public constructor(endpoint: string) {
    super(Resources.formatEndpointRefused(endpoint));

    this.endpoint = endpoint;
  }
}
