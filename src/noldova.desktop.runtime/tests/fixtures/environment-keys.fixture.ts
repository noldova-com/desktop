/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IEnvironmentKeys } from "../../src/interfaces/i-environment-keys.js";
import { RegistryVariable } from "../../src/models/registry-variable.js";

export class EnvironmentKeysFixture implements IEnvironmentKeys {
  public machine: readonly RegistryVariable[] = [];
  public person: readonly RegistryVariable[] = [];
  public failure: unknown = null;
  public reads: number = 0;

  public static plain(variables: Readonly<Record<string, string>>): readonly RegistryVariable[] {
    return Object.entries(variables).map(([name, value]) => new RegistryVariable(name, value, false));
  }

  public readMachine(): readonly RegistryVariable[] {
    this.reads++;
    if (!Object.isNull(this.failure))
      throw this.failure;
    return this.machine;
  }

  public readPerson(): readonly RegistryVariable[] {
    return this.person;
  }
}
