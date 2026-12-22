/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewScript {
  public readonly source: string;
  public id: string | null = null;
  public answered: Promise<void> = Promise.resolve();
  public isDropped: boolean = false;

  public constructor(source: string) {
    this.source = source;
  }
}
