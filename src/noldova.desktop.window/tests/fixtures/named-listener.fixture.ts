/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class NamedListenerFixture<TListener> {
  public readonly name: string;
  public readonly listener: TListener;

  public constructor(name: string, listener: TListener) {
    this.name = name;
    this.listener = listener;
  }
}
