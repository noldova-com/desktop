/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewPermission } from "@noldova/desktop.protocol";

export class WebViewPermissionGrant {
  private readonly origin: string;
  private readonly permissions: readonly WebViewPermission[];
  private isTaken: boolean = false;

  public constructor(origin: string, permissions: readonly WebViewPermission[]) {
    this.origin = origin;
    this.permissions = permissions;
  }

  public get isTakenBack(): boolean {
    return this.isTaken;
  }

  public takeBack(origin: string | null, permissions: readonly WebViewPermission[]): void {
    this.isTaken ||= (Object.isNull(origin) || origin === this.origin) && permissions.some(t => this.permissions.includes(t));
  }
}
