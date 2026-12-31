/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewAppHost } from "../interfaces/i-web-view-app-host.js";
import type { IWebViewAppLinkShell } from "../interfaces/i-web-view-app-link-shell.js";
import { Resources } from "../resources.js";

export class WebViewAppLinkShell implements IWebViewAppLinkShell {
  private readonly apps: IWebViewAppHost;
  private readonly log: (text: string) => void;

  public constructor(apps: IWebViewAppHost, log: (text: string) => void) {
    this.apps = apps;
    this.log = log;
  }

  public findApp(address: string): string | null {
    const scheme = new URL(address).protocol.slice(0, -1);
    const name = this.apps.isOwn(scheme) ? String.empty : this.apps.readName(`${scheme}${Resources.addressSchemeEnd}`).trim();
    const shown = name.endsWith(Resources.desktopEntrySuffix) ? name.slice(0, -Resources.desktopEntrySuffix.length) : name;
    return shown.length === 0 ? null : shown.slice(0, Resources.appLinkNameLimit);
  }

  public async openAsync(address: string): Promise<boolean> {
    try {
      await this.apps.openAsync(address);
      return true;
    }
    catch {
      this.log(Resources.formatAppLinkNotOpened(new URL(address).protocol));
      return false;
    }
  }
}
