/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class NamedListener<T> {
  public readonly name: string;
  public readonly listener: T;

  public constructor(name: string, listener: T) {
    this.name = name;
    this.listener = listener;
  }
}
