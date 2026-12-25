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
  tryWritingAsync(profile: string): Promise<void>;
  readFreeBytesAsync(profile: string): Promise<number>;
  removeAsync(folder: string): Promise<void>;
}
