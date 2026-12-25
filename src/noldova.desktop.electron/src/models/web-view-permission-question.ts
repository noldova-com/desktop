/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewPermission } from "@noldova/desktop.protocol";

export class WebViewPermissionQuestion {
  private readonly told: PromiseWithResolvers<boolean> = Promise.withResolvers();

  public readonly id: string;
  public readonly origin: string;
  public readonly permissions: readonly WebViewPermission[];

  public constructor(id: string, origin: string, permissions: readonly WebViewPermission[]) {
    this.id = id;
    this.origin = origin;
    this.permissions = permissions;
  }

  public get answered(): Promise<boolean> {
    return this.told.promise;
  }

  public settle(isAllowed: boolean): void {
    this.told.resolve(isAllowed);
  }

  public asksFor(permissions: readonly WebViewPermission[]): boolean {
    return this.permissions.length === permissions.length && permissions.every(t => this.permissions.includes(t));
  }
}
