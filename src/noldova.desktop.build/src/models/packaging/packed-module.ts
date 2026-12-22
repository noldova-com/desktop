/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonReader } from "@noldova/context.json";

import type { ModuleDeclaration } from "../modules/module-declaration.ts";
import { Resources } from "../../resources.ts";

export class PackedModule {
  public readonly id: string;
  public readonly platforms: readonly string[] | null;
  public readonly dependencies: readonly string[];
  public readonly switchSetting: string | null;

  public constructor(id: string, platforms: readonly string[] | null, dependencies: readonly string[], switchSetting: string | null) {
    this.id = id;
    this.platforms = platforms;
    this.dependencies = dependencies;
    this.switchSetting = switchSetting;
  }

  public static fromDeclaration(module: Pick<ModuleDeclaration, "id" | "platforms" | "dependencies" | "switchSetting">): PackedModule {
    return new PackedModule(module.id, module.platforms, module.dependencies, module.switchSetting);
  }

  public static read(module: JsonReader): PackedModule {
    return new PackedModule(module.readString(Resources.packedModuleIdField),
      Object.isNull(module.readValue(Resources.packedModulePlatformsField)) ? null : module.readStringArray(Resources.packedModulePlatformsField),
      module.readStringArray(Resources.packedModuleDependenciesField),
      Object.isNull(module.readValue(Resources.packedModuleSwitchField)) ? null : module.readString(Resources.packedModuleSwitchField));
  }
}
