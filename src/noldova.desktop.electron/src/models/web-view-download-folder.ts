/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstatSync, mkdtempSync, readdirSync } from "node:fs";
import { join } from "node:path";

import "@noldova/context.core";

import { WebViewDownloadFolderReplacedException } from "../exceptions/web-view-download-folder-replaced.exception.js";
import { Resources } from "../resources.js";

export class WebViewDownloadFolder {
  private readonly identity: string;

  public readonly path: string;

  private constructor(path: string) {
    this.path = path;
    this.identity = WebViewDownloadFolder.readIdentity(path);
  }

  public static create(parent: string): WebViewDownloadFolder {
    return new WebViewDownloadFolder(mkdtempSync(join(parent, Resources.webViewDownloadFolderPrefix)));
  }

  public get isOwn(): boolean {
    try {
      return WebViewDownloadFolder.readIdentity(this.path) === this.identity;
    }
    catch {
      return false;
    }
  }

  public get isEmpty(): boolean {
    return this.isOwn && readdirSync(this.path).length === 0;
  }

  public holds(name: string): boolean {
    return this.isOwn && lstatSync(join(this.path, name), { throwIfNoEntry: false })?.isFile() === true;
  }

  public holdsOnly(name: string): boolean {
    return this.isOwn && readdirSync(this.path, { withFileTypes: true }).every(t => t.name === name && t.isFile());
  }

  public throwIfReplaced(): void {
    if (!this.isOwn)
      throw new WebViewDownloadFolderReplacedException(this.path);
  }

  private static readIdentity(path: string): string {
    const found = lstatSync(path, { bigint: true });
    return Resources.formatFolderIdentity(found.dev, found.ino, found.birthtimeNs);
  }
}
