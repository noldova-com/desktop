/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IDeveloperToolsAnswers {
  embedderMessageAck(id: number, answer: Readonly<Record<string, number>>): void;
  dispatchMessage(text: string): void;
}
