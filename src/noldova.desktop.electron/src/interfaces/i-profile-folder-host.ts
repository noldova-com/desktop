/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ProfileHolder } from "../enums/profile-holder.js";

export interface IProfileFolderHost {
  findHolderAsync(profile: string): Promise<ProfileHolder>;
  createAsync(profile: string): Promise<void>;
  tryWritingAsync(folder: string): Promise<void>;
  readFreeBytesAsync(folder: string): Promise<number>;
  removeAsync(folder: string): Promise<void>;
}
