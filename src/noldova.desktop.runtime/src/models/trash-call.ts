/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class TrashCall {
  private readonly wait: PromiseWithResolvers<void>;

  public readonly connection: number;

  public constructor(connection: number, wait: PromiseWithResolvers<void>) {
    this.connection = connection;
    this.wait = wait;
  }

  public complete(): void {
    this.wait.resolve();
  }

  public fail(error: Error): void {
    this.wait.reject(error);
  }
}
