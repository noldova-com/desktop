/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { chmodSync, lstatSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

import "@noldova/context.core";
import type { IFolderProtector } from "@noldova/desktop.runtime";

import type { IApplicationHost } from "../interfaces/i-application-host.js";
import type { IWebViewEngineFolder } from "../interfaces/i-web-view-engine-folder.js";
import { Resources } from "../resources.js";

export class WebViewEngineFolder implements IWebViewEngineFolder {
  private readonly app: Pick<IApplicationHost, "getPath" | "setPath">;
  private readonly protector: IFolderProtector;
  private readonly log: (text: string) => void;
  private protection: Promise<void> | null = null;
  private prepared: string = String.empty;
  private own: string | null = null;
  private person: string = String.empty;
  private isFailureLogged: boolean = false;

  public constructor(app: Pick<IApplicationHost, "getPath" | "setPath">, protector: IFolderProtector, log: (text: string) => void) {
    this.app = app;
    this.protector = protector;
    this.log = log;
  }

  public get path(): string | null {
    return this.own;
  }

  public get isOnOtherDrive(): boolean {
    if (Object.isNull(this.own))
      return false;
    try {
      return statSync(this.own, { bigint: true }).dev !== statSync(this.readPersonFolder(), { bigint: true }).dev;
    }
    catch {
      return false;
    }
  }

  public readPersonFolder(): string {
    const named = this.app.getPath(Resources.downloadsPath);
    return named === this.own ? this.person : named;
  }

  public async keepApartAsync(): Promise<void> {
    try {
      const folder = this.locate();
      this.prepare(folder);
      this.protection ??= this.protector.protectAsync(folder);
      await this.protection;
      const person = this.app.getPath(Resources.downloadsPath);
      if (person === this.own)
        return;
      this.app.setPath(Resources.downloadsPath, folder);
      this.person = person;
      this.own = this.app.getPath(Resources.downloadsPath);
    }
    catch (error) {
      if (!this.isFailureLogged)
        this.log(Resources.formatWebViewEngineFolderUnused(String(error)));
      this.isFailureLogged = true;
      this.giveBack();
    }
  }

  public list(): readonly string[] {
    try {
      const folder = this.locate();
      return WebViewEngineFolder.isFolder(folder)
        ? readdirSync(folder, { withFileTypes: true }).filter(t => t.isFile() && Resources.webViewEngineFilePattern.test(t.name)).map(t => t.name) : [];
    }
    catch (error) {
      this.log(Resources.formatWebViewEngineFileLeft(String(error)));
      return [];
    }
  }

  public remove(names: readonly string[]): void {
    for (const name of names)
      try {
        rmSync(join(this.locate(), name), Resources.webViewDownloadFileRemoval);
      }
      catch (error) {
        this.log(Resources.formatWebViewEngineFileLeft(String(error)));
      }
  }

  private locate(): string {
    return join(this.app.getPath(Resources.sessionDataPath), Resources.webViewEngineFolder);
  }

  private prepare(folder: string): void {
    const isMissing = !WebViewEngineFolder.isFolder(folder);
    if (isMissing)
      mkdirSync(folder, { mode: Resources.webViewEngineFolderMode });
    chmodSync(folder, Resources.webViewEngineFolderMode);
    const found = statSync(folder, { bigint: true });
    const prepared = Resources.formatFolderIdentity(found.dev, found.ino, found.birthtimeNs);
    if (isMissing || prepared !== this.prepared)
      this.protection = null;
    this.prepared = prepared;
  }

  private giveBack(): void {
    if (Object.isNull(this.own))
      return;
    if (this.app.getPath(Resources.downloadsPath) === this.own)
      this.app.setPath(Resources.downloadsPath, this.person);
    this.own = null;
  }

  private static isFolder(path: string): boolean {
    return lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
  }
}
