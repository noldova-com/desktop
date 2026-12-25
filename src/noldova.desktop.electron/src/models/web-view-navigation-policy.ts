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
  public readonly opensLocal: boolean;

  public constructor(origins: readonly string[], permission: symbol | null = null, opensLocal: boolean = false) {
    this.origins = [...origins];
    this.permission = permission;
    this.opensLocal = opensLocal;
  }

  public openingLocal(opensLocal: boolean): WebViewNavigationPolicy {
    return opensLocal === this.opensLocal ? this : new WebViewNavigationPolicy(this.origins, this.permission, opensLocal);
  }
}
