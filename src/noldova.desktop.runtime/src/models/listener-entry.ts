/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ListenerEntry<T> {
  public readonly listener: (value: T) => void | Promise<void>;

  public constructor(listener: (value: T) => void | Promise<void>) {
    this.listener = listener;
  }
}
