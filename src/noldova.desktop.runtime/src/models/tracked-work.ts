/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WorkKind } from "@noldova/desktop.protocol";

export class TrackedWork {
  public readonly owner: string;
  public readonly kind: WorkKind | null;

  public constructor(owner: string, kind: WorkKind | null) {
    this.owner = owner;
    this.kind = kind;
  }
}
