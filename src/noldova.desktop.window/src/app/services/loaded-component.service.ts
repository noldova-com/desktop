/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, type Type } from "@angular/core";

import "@noldova/context.core";

@Injectable({ providedIn: "root" })
export class LoadedComponentService {
  private readonly components: WeakMap<() => Promise<Type<unknown>>, Type<unknown>> = new WeakMap();

  public find(load: () => Promise<Type<unknown>>): Type<unknown> | null {
    return this.components.get(load) ?? null;
  }

  public async loadAsync(load: () => Promise<Type<unknown>>): Promise<Type<unknown>> {
    const component = await load();
    this.components.set(load, component);
    return component;
  }
}
