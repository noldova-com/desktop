/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { join } from "node:path";

import "@noldova/context.core";

import { Resources } from "../resources.js";

export class BrowserDefaults {
  private readonly platform: string;
  private readonly id: string;
  private readonly program: string;
  private readonly installed: (file: string) => boolean;
  private readonly mimeAsync: (args: readonly string[]) => Promise<string>;
  private readonly handlerAsync: (url: string) => Promise<string>;
  private readonly settingsAsync: (url: string) => Promise<void>;
  private readonly isDefault: (scheme: string) => boolean;
  private readonly request: (scheme: string) => boolean;

  public constructor(platform: string, id: string, program: string, installed: (file: string) => boolean, mimeAsync: (args: readonly string[]) => Promise<string>,
    handlerAsync: (url: string) => Promise<string>, settingsAsync: (url: string) => Promise<void>, isDefault: (scheme: string) => boolean, request: (scheme: string) => boolean) {
    this.platform = platform;
    this.id = id;
    this.program = program;
    this.installed = installed;
    this.mimeAsync = mimeAsync;
    this.handlerAsync = handlerAsync;
    this.settingsAsync = settingsAsync;
    this.isDefault = isDefault;
    this.request = request;
  }

  public async readAsync(ask: boolean, log: (message: string) => void): Promise<readonly (boolean | null)[]> {
    const schemes = [Resources.browserHttp, Resources.browserHttps];
    const desktop = this.id + Resources.mainProcessFileSuffix;
    if (this.platform === Resources.linuxPlatform && !this.installed(join(Resources.browserDesktopFolder, desktop)))
      return [null, null];
    if (ask) {
      try {
        if (this.platform === Resources.windowsPlatform)
          await this.settingsAsync(Resources.browserSettings + encodeURIComponent(this.id));
        else if (this.platform === Resources.linuxPlatform)
          await this.mimeAsync([Resources.browserDefault, desktop, ...schemes.map(t => Resources.browserHandler + t)]);
        else if (this.platform === Resources.macPlatform)
          for (const scheme of schemes)
            this.request(scheme);
      }
      catch (error) {
        log(Resources.formatBrowserRequestFailure(String(error)));
      }
    }
    return Promise.all(schemes.map(t => this.readSchemeAsync(t, desktop)));
  }

  private async readSchemeAsync(scheme: string, desktop: string): Promise<boolean | null> {
    try {
      if (this.platform === Resources.macPlatform)
        return this.isDefault(scheme);
      if (this.platform === Resources.windowsPlatform) {
        const handler = await this.handlerAsync(scheme + Resources.browserProbeSuffix);
        return String.isNullOrWhitespace(handler) ? null : handler.toLowerCase() === this.program.toLowerCase();
      }
      if (this.platform === Resources.linuxPlatform) {
        const handler = (await this.mimeAsync([Resources.browserQuery, Resources.browserDefault, Resources.browserHandler + scheme])).trim();
        return handler.length === 0 ? null : handler === desktop;
      }
    }
    catch {
      return null;
    }
    return null;
  }
}
