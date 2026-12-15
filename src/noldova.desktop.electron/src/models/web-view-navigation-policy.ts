/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewNavigationPolicy {
  public readonly origins: readonly string[];
  public readonly permission: symbol | null;

  public constructor(origins: readonly string[], permission: symbol | null = null) {
    this.origins = [...origins];
    this.permission = permission;
  }
}
