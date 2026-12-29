/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class CloseQuestionsFixture {
  private readonly answers: Map<string, (canClose: boolean) => void> = new Map();

  public readonly asked: string[] = [];

  public askAsync(instance: string): Promise<boolean> {
    this.asked.push(instance);
    return new Promise<boolean>(resolve => {
      this.answers.set(instance, resolve);
    });
  }

  public answer(instance: string, canClose: boolean): void {
    const answer = this.answers.get(instance);
    if (Object.isUndefined(answer))
      throw new Error(`${instance} isn't asked.`);
    this.answers.delete(instance);
    answer(canClose);
  }

  public async settleAsync(): Promise<void> {
    for (let turn = 0; turn < 50; turn += 1)
      await Promise.resolve();
  }
}
