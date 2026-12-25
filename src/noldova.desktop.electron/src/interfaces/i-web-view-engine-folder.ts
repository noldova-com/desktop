/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewEngineFolder {
  readonly path: string | null;
  readonly isOnOtherDrive: boolean;

  readPersonFolder(): string;
  keepApartAsync(): Promise<void>;
  list(): readonly string[];
  remove(names: readonly string[]): void;
}
