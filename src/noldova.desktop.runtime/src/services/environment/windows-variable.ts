/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class WindowsVariable {
  public static read(environment: Readonly<Record<string, string | undefined>>, name: string): string | undefined {
    const upper = name.toUpperCase();
    return Object.entries(environment).find(([t]) => t.toUpperCase() === upper)?.[1];
  }
}
