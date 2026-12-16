/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { QualifiedName } from "@noldova/desktop.protocol";

import { Registration } from "../../models/registration.js";
import { WithdrawalListener } from "../../models/withdrawal-listener.js";

export class Withdrawals {
  private readonly listeners: Set<WithdrawalListener> = new Set();

  public listen(name: QualifiedName, listener: () => void): Registration {
    const entry = new WithdrawalListener(name.text, listener);
    this.listeners.add(entry);
    return new Registration(() => this.listeners.delete(entry));
  }

  public static notify(taken: readonly WithdrawalListener[]): void {
    const failures: unknown[] = [];
    for (const entry of taken) {
      try {
        entry.listener();
      }
      catch (error) {
        failures.push(error);
      }
    }
    if (failures.length > 0)
      throw failures[0];
  }

  public take(name: QualifiedName): WithdrawalListener[] {
    const taken = [...this.listeners].filter(t => t.name === name.text);
    for (const entry of taken)
      this.listeners.delete(entry);
    return taken;
  }
}
