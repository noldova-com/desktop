/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";

export class FakeFormFrame {
  public readonly id: string;
  public readonly session: string;
  public loader: string;
  public state: string | null = "Clean";
  public isUnsent: boolean = false;
  public isLost: boolean = false;
  public answer: Promise<void> = Promise.resolve();
  public settled: Promise<void> = Promise.resolve();

  public constructor(id: string, loader: string, session: string = String.empty) {
    this.id = id;
    this.loader = loader;
    this.session = session;
  }

  public get script(): string {
    return `script of ${this.id} ${this.loader}`;
  }
}
