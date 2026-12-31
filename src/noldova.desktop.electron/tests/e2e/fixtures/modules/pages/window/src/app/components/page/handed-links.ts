/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class HandedLinks {
  private static readonly links: Map<string, string> = new Map();

  public static keep(instance: string, address: string): string {
    const shown = new URL(address);
    if (shown.username.length + shown.password.length === 0)
      return address;
    HandedLinks.links.set(instance, address);
    shown.username = "";
    shown.password = "";
    return shown.href;
  }

  public static take(instance: string): string | null {
    const address = HandedLinks.links.get(instance) ?? null;
    HandedLinks.links.delete(instance);
    return address;
  }
}
