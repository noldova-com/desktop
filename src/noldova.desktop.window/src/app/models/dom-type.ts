/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class DomType {
  public static is<T>(value: unknown, type: abstract new (...values: never[]) => T): value is T {
    if (value instanceof type)
      return true;
    for (let kind: object | null = Object.getPrototypeOf(Object(value)); !Object.isNull(kind); kind = Object.getPrototypeOf(kind))
      if (kind.constructor.name === type.name)
        return true;
    return false;
  }
}
