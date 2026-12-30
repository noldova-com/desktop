/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Type } from "@angular/core";

import type { ContentPadding } from "../enums/content-padding.js";
import type { WindowPartContext } from "./window-part-context.js";

export class ContributionMatch {
  public readonly loadComponent: () => Promise<Type<unknown>>;
  public readonly context: WindowPartContext | null;
  public readonly padding: ContentPadding;
  public readonly whenReady: ((instance: string | undefined) => void | Promise<void>) | null;

  public constructor(loadComponent: () => Promise<Type<unknown>>, context: WindowPartContext | null, padding: ContentPadding,
    whenReady: ((instance: string | undefined) => void | Promise<void>) | null = null) {
    this.loadComponent = loadComponent;
    this.context = context;
    this.padding = padding;
    this.whenReady = whenReady;
  }
}
