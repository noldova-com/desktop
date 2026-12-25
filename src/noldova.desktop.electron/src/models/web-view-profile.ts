/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../resources.js";

export class WebViewProfile {
  public readonly id: string;
  public readonly folder: string;
  public readonly isTemporary: boolean;

  public constructor(id: string, folder: string, isTemporary: boolean) {
    this.id = id;
    this.folder = folder;
    this.isTemporary = isTemporary;
  }

  public get partition(): string {
    return this.isTemporary ? this.id.slice(Resources.webViewPartitionPrefix.length) : this.id;
  }

  public static idOf(partition: string): string {
    return partition.startsWith(Resources.webViewPartitionPrefix) ? partition : `${Resources.webViewPartitionPrefix}${partition}`;
  }
}
