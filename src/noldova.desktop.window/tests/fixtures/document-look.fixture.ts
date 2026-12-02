/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IDocumentUpdate } from "../../src/app/interfaces/i-document-update";

export class DocumentLookFixture {
  public readonly call: string;
  public readonly change: IDocumentUpdate;

  public constructor(call: string, change: IDocumentUpdate) {
    this.call = call;
    this.change = change;
  }
}
