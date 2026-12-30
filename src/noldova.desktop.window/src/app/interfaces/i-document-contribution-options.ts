/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Type } from "@angular/core";

export interface IDocumentContributionOptions {
  readonly tabRowPlace?: string;
  readonly isRenamable?: boolean;
  readonly showsWorkDot?: boolean;
  readonly drawsWindowRow?: boolean;
  readonly preferredWidth?: number;
  readonly whenReady?: (instance: string | undefined) => void | Promise<void>;
  readonly loadWhenNone?: () => Promise<Type<unknown>>;
}
