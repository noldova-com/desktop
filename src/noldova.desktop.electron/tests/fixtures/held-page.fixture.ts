/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
export class HeldPage {
  public readonly filter: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  public readonly controls: PromiseWithResolvers<void> = Promise.withResolvers<void>();
}
