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

  public report(name: QualifiedName): void {
    for (const entry of [...this.listeners].filter(t => t.name === name.text))
      if (this.listeners.delete(entry))
        entry.listener();
  }
}
