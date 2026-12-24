/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IRestoreDrive {
  identifyAsync(file: string): Promise<string | null>;

  findOriginAsync(file: string): Promise<string | null>;

  readAsync(file: string): Promise<string | null>;

  replaceAsync(file: string, text: string): Promise<void>;

  createAsync(file: string): Promise<string>;

  linkAsync(from: string, to: string): Promise<void>;

  removeAsync(file: string, print: string, confirmAsync?: () => Promise<void>): Promise<void>;

  createFolderAsync(folder: string): Promise<boolean>;

  removeEmptyFolderAsync(folder: string): Promise<void>;

  flushFolderAsync(folder: string): Promise<void>;
}
