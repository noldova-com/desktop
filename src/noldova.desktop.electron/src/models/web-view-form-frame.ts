/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
export class WebViewFormFrame {
  public readonly session: string | null;
  public readonly id: string;
  public readonly loader: string;

  public constructor(session: string | null, id: string, loader: string) {
    this.session = session;
    this.id = id;
    this.loader = loader;
  }

  public get key(): string {
    return `${this.id} ${this.loader}`;
  }
}
