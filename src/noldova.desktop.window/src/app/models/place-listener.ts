/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IDocumentPlacesOptions } from "../interfaces/i-document-places-options.js";

export class PlaceListener {
  public readonly show: (place: string, instance: string | null) => unknown;
  public readonly options: IDocumentPlacesOptions;

  public constructor(show: (place: string, instance: string | null) => unknown, options: IDocumentPlacesOptions) {
    this.show = show;
    this.options = options;
  }
}
