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
import { WebViewApp } from "../models/web-view-app.js";
import { Resources } from "../resources.js";

export class WebViewAppLinkShell implements IWebViewAppLinkShell {
  private readonly apps: IWebViewAppHost;
  private readonly platform: string;
  private readonly log: (text: string) => void;

  public constructor(apps: IWebViewAppHost, platform: string, log: (text: string) => void) {
    this.apps = apps;
    this.platform = platform;
    this.log = log;
  }

  public async findAppAsync(address: string): Promise<WebViewApp | null> {
    const scheme = new URL(address).protocol.slice(0, -1);
    const asked = `${scheme}${Resources.addressSchemeEnd}`;
    const path = this.platform === Resources.linuxPlatform ? String.empty : await this.readPathAsync(asked);
    const name = this.apps.isOwn(scheme) ? String.empty : this.apps.readName(asked).trim();
    const isEntry = name.endsWith(Resources.desktopEntrySuffix);
    const shown = isEntry ? name.slice(0, -Resources.desktopEntrySuffix.length) : name;
    const program = this.platform === Resources.linuxPlatform && isEntry ? name : path;
    if (shown.length === 0 || this.isOwnProgram(program))
      return null;
    return new WebViewApp(shown.slice(0, Resources.appLinkNameLimit), program);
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

  private async readPathAsync(address: string): Promise<string> {
    try {
      return await this.apps.readPathAsync(address);
    }
    catch {
      return String.empty;
    }
  }

  private isOwnProgram(program: string): boolean {
    const found = program.toLowerCase();
    return found.length > 0 && this.apps.programs.map(t => t.toLowerCase()).some(t => t === found || t.startsWith(`${found}${Resources.urlSeparator}`));
  }
}
