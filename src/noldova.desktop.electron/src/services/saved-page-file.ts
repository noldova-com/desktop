/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import { FileIdentity } from "@noldova/desktop.runtime";

import { CaughtFailure } from "../models/caught-failure.js";
import { Resources } from "../resources.js";
import { FileBody } from "./file-body.js";
import { LaunchFile } from "./launch-file.js";
import { SavedPageAccess } from "./saved-page-access.js";

export class SavedPageFile {
  public readonly access: SavedPageAccess;
  public readonly url: string;
  private readonly file: string;
  private readonly folder: string;
  private failed: boolean = false;

  private constructor(contents: number, url: string) {
    this.url = SavedPageFile.displayOf(url);
    this.file = fileURLToPath(url);
    this.folder = basename(this.file, extname(this.file)) + Resources.savedPageFolderSuffix;
    this.access = new SavedPageAccess(contents, basename(this.file));
  }

  public static displayOf(url: string): string {
    return Resources.fileProtocol + Resources.webViewOriginSeparator + Resources.urlSeparator + encodeURIComponent(basename(fileURLToPath(url)));
  }

  public static create(contents: number, url: string): SavedPageFile | null {
    return LaunchFile.addressOf(url) === url ? new SavedPageFile(contents, url) : null;
  }

  public async serveAsync(request: Request): Promise<Response> {
    const admitted = this.access.take(request);
    if (Object.isNull(admitted))
      return SavedPageFile.missing();
    if (admitted.resourceType === Resources.mainFrameResource) {
      const response = await this.readAsync([basename(this.file)], Resources.savedPageTypes.get(extname(this.file).toLowerCase()));
      if (!response.ok) {
        this.access.end();
        this.failed = true;
        return new Response(Resources.missingPageBody, {
          status: Resources.notFoundStatus, headers: { ...Resources.savedPageHeaders, [Resources.contentTypeHeader]: Resources.missingPageType }
        });
      }
      return response;
    }
    const parts = this.partsOf(new URL(request.url).pathname);
    if (Object.isNull(parts))
      return SavedPageFile.missing();
    const type = Resources.savedPartTypes.get(extname(join(...parts)).toLowerCase());
    if ((type === Resources.savedPageCss) !== (admitted.resourceType === Resources.savedPageStyle))
      return SavedPageFile.missing();
    return this.readAsync(parts, type);
  }

  public takeFailure(): boolean {
    const failed = this.failed;
    this.failed = false;
    return failed;
  }

  private partsOf(path: string): string[] | null {
    if (Resources.windowPageEscapePattern.test(path))
      return null;
    try {
      const parts = decodeURIComponent(path.slice(1)).split(Resources.urlSeparator);
      return parts.length > 1 && parts[0] === this.folder && parts.every(t =>
        !t.startsWith(Resources.extensionSeparator) && !t.includes("%") && Resources.plainFileNamePattern.test(t)) ? parts : null;
    }
    catch (error) {
      CaughtFailure.expect(error, URIError);
      return null;
    }
  }

  private async readAsync(parts: string[], type: string | undefined): Promise<Response> {
    if (Object.isUndefined(type))
      return SavedPageFile.missing();
    try {
      const root = await realpath(dirname(this.file));
      let file = root;
      for (const part of parts.slice(0, -1)) {
        file = join(file, part);
        if (!(await lstat(file)).isDirectory())
          return SavedPageFile.missing();
      }
      const path = join(root, ...parts);
      const before = await lstat(path, { bigint: true });
      if (!before.isFile() || before.nlink !== 1n || await realpath(path) !== path)
        return SavedPageFile.missing();
      const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
      let streaming = false;
      try {
        const after = await handle.stat({ bigint: true });
        if (!after.isFile() || FileIdentity.of(before) !== FileIdentity.of(after) || await realpath(path) !== path || !this.access.active)
          return SavedPageFile.missing();
        const response = new Response(FileBody.streamOf(handle), { headers: { ...Resources.savedPageHeaders, [Resources.contentTypeHeader]: type } });
        streaming = true;
        return response;
      }
      finally {
        if (!streaming)
          await handle.close();
      }
    }
    catch (error) {
      CaughtFailure.expect(error, Error);
      return SavedPageFile.missing();
    }
  }

  private static missing(): Response {
    return new Response(null, { status: Resources.notFoundStatus, headers: Resources.savedPageHeaders });
  }
}
