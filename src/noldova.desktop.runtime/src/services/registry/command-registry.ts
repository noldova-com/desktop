/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { CommandList, type QualifiedName } from "@noldova/desktop.protocol";

import { CommandRegisteredException } from "../../exceptions/command-registered.exception.js";
import { Registration } from "../../models/registration.js";
import type { RuntimeCommand } from "../../models/runtime-command.js";
import { Withdrawals } from "./withdrawals.js";

export class CommandRegistry {
  private readonly commands: Map<string, RuntimeCommand> = new Map();
  private readonly owners: Map<string, Registration> = new Map();
  private readonly watches: Map<RuntimeCommand, Registration> = new Map();
  private readonly withdrawals: Withdrawals = new Withdrawals();
  private readonly changed: (list: CommandList) => void;
  private sequence: number = 0;

  public constructor(changed: (list: CommandList) => void = () => undefined) {
    this.changed = changed;
  }

  public get list(): CommandList {
    return new CommandList([...this.commands.values()].map(t => t.info), this.sequence);
  }

  public listFor(client: string): CommandList {
    return new CommandList([...this.commands.values()].filter(t => Object.isNull(t.onlyFor) || t.onlyFor === client).map(t => t.info), this.sequence);
  }

  public register(command: RuntimeCommand): Registration {
    const name = command.info.name.text;
    if (this.commands.has(name))
      throw new CommandRegisteredException(name);

    const registration = new Registration(() => this.unregister(command, registration));
    this.commands.set(name, command);
    this.owners.set(name, registration);
    this.watches.set(command, command.onChanged(() => this.publish()));
    this.publish();
    return registration;
  }

  public find(name: QualifiedName): RuntimeCommand | undefined {
    return this.commands.get(name.text);
  }

  public onWithdrawn(name: QualifiedName, listener: () => void): Registration {
    return this.withdrawals.listen(name, listener);
  }

  private unregister(command: RuntimeCommand, registration: Registration): void {
    const name = command.info.name.text;
    if (this.owners.get(name) !== registration)
      return;
    this.owners.delete(name);
    this.commands.delete(name);
    this.watches.get(command)?.[Symbol.dispose]();
    this.watches.delete(command);
    const taken = this.withdrawals.take(command.info.name);
    try {
      this.publish();
    }
    finally {
      Withdrawals.notify(taken);
    }
  }

  private publish(): void {
    this.sequence++;
    this.changed(this.list);
  }
}
