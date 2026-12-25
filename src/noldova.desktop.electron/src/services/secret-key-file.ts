/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { JsonReader } from "@noldova/context.json";

import type { IApplicationHost } from "../interfaces/i-application-host.js";
import { Resources } from "../resources.js";

export class SecretKeyFile {
  private readonly app: Pick<IApplicationHost, "getPath">;
  private readonly platform: string;
  private readonly pauseAsync: (milliseconds: number) => Promise<void>;

  public constructor(app: Pick<IApplicationHost, "getPath">, platform: string, pauseAsync: (milliseconds: number) => Promise<void>) {
    this.app = app;
    this.platform = platform;
    this.pauseAsync = pauseAsync;
  }

  public async waitAsync(): Promise<boolean> {
    if (this.platform !== Resources.windowsPlatform)
      return true;
    for (let check = 0; check < Resources.secretKeyChecks; check++) {
      if (await this.hasKeyAsync())
        return true;
      await this.pauseAsync(Resources.secretKeyCheckInterval);
    }
    return this.hasKeyAsync();
  }

  private async hasKeyAsync(): Promise<boolean> {
    try {
      const file = join(this.app.getPath(Resources.sessionDataPath), Resources.secretKeyFile);
      const key = JsonReader.parse(await readFile(file, Resources.textEncoding)).readObject(Resources.secretKeySection).readString(Resources.secretKeyField);
      return key.length > 0;
    }
    catch {
      return false;
    }
  }
}
