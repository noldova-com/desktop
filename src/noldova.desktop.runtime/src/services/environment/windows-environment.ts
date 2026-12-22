/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import { StringBuilder } from "@noldova/context.text";

import type { IEnvironmentKeys } from "../../interfaces/i-environment-keys.js";
import type { IEnvironmentSource } from "../../interfaces/i-environment-source.js";
import { CaughtFailure } from "../../models/caught-failure.js";
import { EnvironmentVariable } from "../../models/environment-variable.js";
import type { RegistryVariable } from "../../models/registry-variable.js";
import { Resources } from "../../resources.js";

export class WindowsEnvironment implements IEnvironmentSource {
  private readonly environment: Readonly<Record<string, string>>;
  private readonly keys: IEnvironmentKeys;
  private readonly diagnostics: Writable;
  private isEnded: boolean = false;

  public constructor(environment: Readonly<Record<string, string>>, keys: IEnvironmentKeys, diagnostics: Writable) {
    this.environment = environment;
    this.keys = keys;
    this.diagnostics = diagnostics;
  }

  public readAsync(): Promise<Readonly<Record<string, string>>> {
    return Promise.resolve(this.isEnded ? this.environment : this.read());
  }

  public end(): void {
    this.isEnded = true;
  }

  private read(): Readonly<Record<string, string>> {
    try {
      return WindowsEnvironment.build(this.environment, this.keys.readMachine(), this.keys.readPerson());
    }
    catch (error) {
      const failure = CaughtFailure.expect(error, Error);
      this.diagnostics.write(Resources.formatEnvironmentUnread(failure.cause instanceof Error ? `${failure.message} ${failure.cause.message}` : failure.message));
      return this.environment;
    }
  }

  private static build(environment: Readonly<Record<string, string>>, machine: readonly RegistryVariable[],
    person: readonly RegistryVariable[]): Readonly<Record<string, string>> {
    const variables = new Map<string, EnvironmentVariable>();
    for (const [name, value] of Object.entries(environment))
      variables.set(name.toUpperCase(), new EnvironmentVariable(name, value));
    const machinePath = WindowsEnvironment.apply(variables, machine);
    const personPath = WindowsEnvironment.apply(variables, person);
    if (!Object.isUndefined(machinePath) && !Object.isUndefined(personPath))
      variables.set(Resources.pathVariable, new EnvironmentVariable(machinePath.name, `${machinePath.value}${path.win32.delimiter}${personPath.value}`));
    return Object.fromEntries([...variables.values()].map(t => [t.name, t.value]));
  }

  private static apply(variables: Map<string, EnvironmentVariable>, scope: readonly RegistryVariable[]): EnvironmentVariable | undefined {
    let scopePath: EnvironmentVariable | undefined;
    for (const isExpandedPass of [false, true])
      for (const { name, value, isExpandable } of scope) {
        if (isExpandable !== isExpandedPass)
          continue;
        const variable = new EnvironmentVariable(name, isExpandable ? WindowsEnvironment.expand(value, variables) : value);
        variables.set(name.toUpperCase(), variable);
        if (name.toUpperCase() === Resources.pathVariable)
          scopePath = variable;
      }
    return scopePath;
  }

  private static expand(value: string, variables: ReadonlyMap<string, EnvironmentVariable>): string {
    const text = new StringBuilder();
    let index = 0;
    for (;;) {
      const start = value.indexOf(Resources.windowsVariableMark, index);
      const end = start === -1 ? -1 : value.indexOf(Resources.windowsVariableMark, start + 1);
      if (end === -1)
        return text.append(value.slice(index)).toString();
      const variable = variables.get(value.slice(start + 1, end).toUpperCase());
      if (Object.isUndefined(variable)) {
        text.append(value.slice(index, end));
        index = end;
      }
      else {
        text.append(value.slice(index, start)).append(variable.value);
        index = end + 1;
      }
    }
  }
}
