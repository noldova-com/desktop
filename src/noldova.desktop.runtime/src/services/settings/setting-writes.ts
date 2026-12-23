/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { SettingScope } from "@noldova/desktop.protocol";

import { ChangesNotSavedException } from "../../exceptions/changes-not-saved.exception.js";
import { Resources } from "../../resources.js";

export class SettingWrites {
  private readonly latest: Map<string, Promise<string | null>> = new Map();

  public follow(name: string, scope: SettingScope | null, device: string | null, saving: Promise<string | null>): void {
    this.keep(SettingWrites.keyOf(name, scope, device), saving);
  }

  public followScope(scope: SettingScope, saving: Promise<string | null>): void {
    this.keep(SettingWrites.keyOf(String.empty, scope, null), saving);
  }

  public followRemoval(scope: SettingScope, saving: Promise<string | null>): void {
    const start = SettingWrites.startOf(scope);
    for (const key of [...this.latest.keys()].filter(t => t.startsWith(start)))
      this.latest.delete(key);
    this.followScope(scope, saving);
  }

  public async savedAsync(): Promise<void> {
    for (const saving of [...this.latest.values()]) {
      const failure = await saving;
      if (!Object.isNull(failure))
        throw new ChangesNotSavedException(failure);
    }
  }

  private keep(key: string, saving: Promise<string | null>): void {
    this.latest.set(key, saving);
    void saving.then(failure => {
      if (Object.isNull(failure) && this.latest.get(key) === saving)
        this.latest.delete(key);
    });
  }

  private static startOf(scope: SettingScope | null): string {
    return JSON.stringify([scope?.name.text ?? Resources.applicationScope, scope?.id ?? Resources.applicationScope]);
  }

  private static keyOf(name: string, scope: SettingScope | null, device: string | null): string {
    return `${SettingWrites.startOf(scope)}${JSON.stringify([name, device])}`;
  }
}
