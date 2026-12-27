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
  public readonly opensNames: boolean;

  public constructor(origins: readonly string[], permission: symbol | null = null, opensLocal: boolean = false, opensNames: boolean = opensLocal) {
    this.origins = [...origins];
    this.permission = permission;
    this.opensLocal = opensLocal;
    this.opensNames = opensNames;
  }

  public openingLocal(opensLocal: boolean, opensNames: boolean = opensLocal): WebViewNavigationPolicy {
    return opensLocal === this.opensLocal && opensNames === this.opensNames ? this
      : new WebViewNavigationPolicy(this.origins, this.permission, opensLocal, opensNames);
  }
}
