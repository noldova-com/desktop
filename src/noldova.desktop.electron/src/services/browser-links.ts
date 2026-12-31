/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import "@noldova/context.core";

import type { IBrowserLink } from "../interfaces/i-browser-link.js";
import { ErrorCode } from "../models/error-code.js";
import { Resources } from "../resources.js";
import { LaunchLink } from "./launch-link.js";
import { WebViewLogins } from "./web-view-logins.js";

export class BrowserLinks {
  private readonly folder: string;
  private readonly pages = new Map<string, string>();
  private startupFile: string | null = null;

  private readonly failed: () => void;
  private readonly takesLogins: boolean;

  public constructor(profile: string, failed: () => void, takesLogins: boolean = false) {
    this.failed = failed;
    this.takesLogins = takesLogins;
    this.folder = join(profile, Resources.browserLinksFolder);
  }

  public get files(): string[] {
    return [...this.pages.values()];
  }

  public keep(address: string, isStartup: boolean = false): boolean {
    const url = LaunchLink.accept(address, this.takesLogins);
    if (Object.isNull(url))
      return false;
    try {
      const first = isStartup && Object.isNull(this.startupFile);
      const name = Resources.formatBrowserLink(Date.now(), first, randomUUID());
      if (BrowserLinks.isHanded(url)) {
        this.pages.set(name, url);
        if (first)
          this.startupFile = name;
        return true;
      }
      mkdirSync(this.folder, { recursive: true, mode: 0o700 });
      const temporary = join(this.folder, name);
      writeFileSync(temporary, url, { flag: Resources.browserLinkCreate, mode: 0o600 });
      const file = temporary + Resources.browserLinkSuffix;
      renameSync(temporary, file);
      if (first)
        this.startupFile = file;
      return true;
    }
    catch {
      this.failed();
      return false;
    }
  }

  public keepHanded(address: string): boolean {
    return LaunchLink.accept(address, this.takesLogins) === address && BrowserLinks.isHanded(address) && this.keep(address);
  }

  public take(): IBrowserLink[] {
    const links: IBrowserLink[] = [];
    const names = this.read(() => readdirSync(this.folder)) ?? [];
    for (const name of [...names.filter(t => t.endsWith(Resources.browserLinkSuffix)), ...this.pages.keys()].sort()) {
      const page = this.pages.get(name);
      if (!Object.isUndefined(page)) {
        links.push({ address: page, isStartup: name === this.startupFile });
        this.pages.delete(name);
        continue;
      }
      const file = join(this.folder, name);
      const address = this.read(() => {
        const info = lstatSync(file);
        if (!info.isFile() || info.size > Resources.webViewAddressLimit)
          return null;
        const value = LaunchLink.validate(readFileSync(file, Resources.textEncoding));
        unlinkSync(file);
        return value;
      });
      if (!Object.isNull(address))
        links.push({ address, isStartup: file === this.startupFile });
    }
    return links;
  }

  private static isHanded(url: string): boolean {
    return url.startsWith(Resources.fileProtocol) || WebViewLogins.holdsLogin(url);
  }

  private read<T>(action: () => T): T | null {
    try {
      return action();
    }
    catch (error) {
      if (!ErrorCode.isOneOf(error, [Resources.missingErrorCode]))
        this.failed();
      return null;
    }
  }
}
