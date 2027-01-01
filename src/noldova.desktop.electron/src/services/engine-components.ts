/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IEngineComponents } from "../interfaces/i-engine-components.js";
import { Resources } from "../resources.js";

export class EngineComponents {
  public static find(engine: object): IEngineComponents | undefined {
    const components: unknown = Reflect.get(engine, Resources.componentsField);
    return EngineComponents.isComponents(components) ? components : undefined;
  }

  public static async watchAsync(components: IEngineComponents | undefined, log: (text: string) => void): Promise<void> {
    try {
      await components?.whenReady();
    }
    catch (error) {
      log(Resources.formatComponentsNotReady([error, ...EngineComponents.readErrors(error)].map(t => EngineComponents.describe(t))));
    }
  }

  private static readErrors(error: unknown): readonly unknown[] {
    try {
      const errors: unknown = Object.isObject(error) ? Reflect.get(error, Resources.componentErrorsField) : null;
      return Array.isArray(errors) ? errors : [];
    }
    catch (failure) {
      return [failure];
    }
  }

  private static describe(reason: unknown): string {
    try {
      return String(reason).trim().replace(Resources.lineBreaks, Resources.lineJoin);
    }
    catch {
      return Resources.componentErrorUnreadable;
    }
  }

  private static isComponents(value: unknown): value is IEngineComponents {
    return Object.isObject(value) && Object.isFunction(Reflect.get(value, Resources.componentsReadyField));
  }
}
