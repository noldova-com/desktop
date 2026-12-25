/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewEngineFolder } from "../../src/interfaces/i-web-view-engine-folder.js";

export class FakeWebViewEngineFolder implements IWebViewEngineFolder {
  private readonly readFolder: () => string;

  public path: string | null = null;
  public isOnOtherDrive: boolean = false;
  public names: string[] = [];
  public readonly removals: string[] = [];

  public constructor(readFolder: () => string) {
    this.readFolder = readFolder;
  }

  public readPersonFolder(): string {
    return this.readFolder();
  }

  public keepApartAsync(): Promise<void> {
    this.path ??= "engine";
    return Promise.resolve();
  }

  public list(): readonly string[] {
    return [...this.names];
  }

  public remove(names: readonly string[]): void {
    this.removals.push(names.join(","));
    this.names = this.names.filter(t => !names.includes(t));
  }
}
