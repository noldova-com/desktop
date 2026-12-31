/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { DataDirectoryReplacedException } from "../../exceptions/data-directory-replaced.exception.js";
import { Resources } from "../../resources.js";
import { FolderAccessFactory } from "../discovery/folder-access-factory.js";
import { OwnershipPlace } from "../ownership/ownership-place.js";
import type { DataDirectory } from "./data-directory.js";
import { PrivateFolder } from "./private-folder.js";

export class OpenedDataDirectory {
  public readonly place: OwnershipPlace;
  public readonly unclosed: string | null;

  private constructor(place: OwnershipPlace, unclosed: string | null) {
    this.place = place;
    this.unclosed = unclosed;
  }

  public static async openAsync(dataDirectory: DataDirectory, platform: string): Promise<OpenedDataDirectory> {
    const folder = new PrivateFolder(dataDirectory.root, FolderAccessFactory.create(platform));
    const unclosed = platform === Resources.windowsPlatform ? null : await folder.closeAsync();
    const place = await OwnershipPlace.readAsync(dataDirectory);
    if (!Object.isNull(folder.place) && folder.place !== place.folder)
      throw new DataDirectoryReplacedException(dataDirectory.root);
    return new OpenedDataDirectory(place, unclosed);
  }
}
