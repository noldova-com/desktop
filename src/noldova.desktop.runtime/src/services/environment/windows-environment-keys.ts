/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IEnvironmentKeys } from "../../interfaces/i-environment-keys.js";
import type { IWindowsEnvironmentAddon } from "../../interfaces/i-windows-environment-addon.js";
import { RegistryVariable } from "../../models/registry-variable.js";
import { Resources } from "../../resources.js";
import { NativeAddon } from "../native/native-addon.js";

export class WindowsEnvironmentKeys implements IEnvironmentKeys {
  private readonly addon: NativeAddon<IWindowsEnvironmentAddon>;

  public constructor(file: string) {
    this.addon = new NativeAddon<IWindowsEnvironmentAddon>(file, [Resources.readEnvironmentKeyFunction]);
  }

  public static create(): WindowsEnvironmentKeys {
    return new WindowsEnvironmentKeys(NativeAddon.locate(Resources.windowsAddonFile));
  }

  private static isRows(value: unknown): value is readonly (readonly [string, string, boolean])[] {
    return Array.isArray(value) && value.every(t => Array.isArray(t) && t.length === Resources.registryVariableLength
      && Object.isString(t[0]) && Object.isString(t[1]) && Object.isBoolean(t[2]));
  }

  public readMachine(): readonly RegistryVariable[] {
    return this.read(true);
  }

  public readPerson(): readonly RegistryVariable[] {
    return this.read(false);
  }

  private read(isMachine: boolean): readonly RegistryVariable[] {
    return this.addon.expect(this.addon.load().readEnvironmentKey(isMachine), WindowsEnvironmentKeys.isRows).map(([name, value, isExpandable]) =>
      new RegistryVariable(name, value, isExpandable));
  }
}
