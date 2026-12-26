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

import { ErrorCode } from "../models/error-code.js";
import { Resources } from "../resources.js";
import { LaunchLink } from "./launch-link.js";

export class BrowserLinks {
  private readonly folder: string;

  private readonly failed: () => void;

  public constructor(profile: string, failed: () => void) {
    this.failed = failed;
    this.folder = join(profile, Resources.browserLinksFolder);
  }

  public keep(address: string): boolean {
    const url = LaunchLink.validate(address);
    if (Object.isNull(url))
      return false;
    try {
      mkdirSync(this.folder, { recursive: true, mode: 0o700 });
      const temporary = join(this.folder, Resources.formatBrowserLink(Date.now(), randomUUID()));
      writeFileSync(temporary, url, { flag: Resources.browserLinkCreate, mode: 0o600 });
      renameSync(temporary, temporary + Resources.browserLinkSuffix);
      return true;
    }
    catch {
      this.failed();
      return false;
    }
  }

  public take(): string[] {
    const links: string[] = [];
    const names = this.read(() => readdirSync(this.folder)) ?? [];
    for (const name of names.sort()) {
      if (!name.endsWith(Resources.browserLinkSuffix))
        continue;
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
        links.push(address);
    }
    return links;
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
