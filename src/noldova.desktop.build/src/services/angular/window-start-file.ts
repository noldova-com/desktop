/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";

import { FolderCreation } from "../files/folder-creation.ts";
import { Resources } from "../../resources.ts";

export class WindowStartFile {
  private readonly app: string;
  private readonly file: string;

  public constructor(root: string, app: string) {
    this.app = app;
    this.file = path.join(root, ...Resources.windowStartFileSegments);
  }

  public get pathFromApp(): string {
    return WindowStartFile.relate(this.app, this.file);
  }

  public async writeAsync(): Promise<void> {
    const folder = path.dirname(this.file);
    await FolderCreation.createAsync(folder);
    await writeFile(this.file, Resources.formatWindowStartFileContent(WindowStartFile.relate(folder, path.join(this.app, ...Resources.windowMainSegments))));
  }

  private static relate(from: string, to: string): string {
    return path.relative(from, to).split(path.sep).join(path.posix.sep);
  }
}
