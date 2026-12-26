/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class PlacedFocus {
  public readonly key: string;
  public readonly element: Element;
  public readonly isAutomatic: boolean;
  public readonly until: number;

  public constructor(key: string, element: Element, isAutomatic: boolean, until: number) {
    this.key = key;
    this.element = element;
    this.isAutomatic = isAutomatic;
    this.until = until;
  }
}
