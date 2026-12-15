/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class ShownView {
  public readonly id: string;
  public readonly event: string = String.empty;
  public readonly address: string = String.empty;
  public readonly title: string = String.empty;
  public readonly keys: string = String.empty;
  public readonly requests: string = String.empty;
  public readonly zoom: string = String.empty;
  public readonly found: string = String.empty;
  public readonly icons: string = String.empty;
  public readonly icon: string = String.empty;

  public constructor(id: string) {
    this.id = id;
  }

  public change(values: Partial<ShownView>): ShownView {
    return Object.assign(new ShownView(this.id), this, values);
  }
}
