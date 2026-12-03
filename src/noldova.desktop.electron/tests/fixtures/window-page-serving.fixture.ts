/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { WindowPageServer } from "@noldova/desktop.electron";

export class WindowPageServing {
  public readonly folder: string;
  public readonly logs: string[] = [];
  private readonly server: WindowPageServer;

  public constructor(folder: string) {
    this.folder = folder;
    this.server = new WindowPageServer(folder, t => this.logs.push(t));
  }

  public serveAsync(address: string, method: string = "GET"): Promise<Response> {
    return this.server.serveAsync(new Request(address, { method }));
  }
}
