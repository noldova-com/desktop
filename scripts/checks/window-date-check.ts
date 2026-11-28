/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import type { RepositoryFiles } from "../structure/repository-files.ts";
import { Resources } from "../resources.ts";
import type { ICheck } from "./interfaces/i-check.ts";

export class WindowDateCheck implements ICheck {
  private readonly root: string;
  private readonly files: RepositoryFiles;

  public readonly title: string = Resources.windowDateCheckTitle;

  public constructor(root: string, files: RepositoryFiles) {
    this.root = root;
    this.files = files;
  }

  public async runAsync(output: Writable): Promise<boolean> {
    const sourceFiles = (await this.files.listAsync()).filter(t => WindowDateCheck.isWindowSource(t));
    const findings: string[] = [];
    for (const file of sourceFiles) {
      const lines = (await readFile(path.join(this.root, file), Resources.encoding)).split(Resources.lineEnd);
      lines.forEach((line, index) => {
        if (Resources.windowDateFormatters.some(t => t.test(line)))
          findings.push(Resources.formatWindowDateFinding(file, index + 1));
      });
    }

    for (const finding of findings)
      output.write(finding);
    output.write(Resources.formatWindowDateChecked(sourceFiles.length));
    return findings.length === 0;
  }

  private static isWindowSource(file: string): boolean {
    return file.startsWith(Resources.windowDateFolderPrefix) && Resources.sourceScriptExtensions.has(path.posix.extname(file)) &&
      !file.endsWith(Resources.declarationsExtension);
  }
}
