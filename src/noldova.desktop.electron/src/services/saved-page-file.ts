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

import "@noldova/context.core";
import { FileIdentity } from "@noldova/desktop.runtime";

import { CaughtFailure } from "../models/caught-failure.js";
import { SavedPageLocation } from "../models/saved-page-location.js";
import { Resources } from "../resources.js";
import { FileBody } from "./file-body.js";
import { LaunchFile } from "./launch-file.js";
import { SavedPageAccess } from "./saved-page-access.js";

export class SavedPageFile {
  public readonly access: SavedPageAccess;
  public readonly url: string;
  private location: SavedPageLocation | null;
  private file: string;
  private readonly folder: string;
  private failedRequest: number | null = null;

  public constructor(contents: number, location: SavedPageLocation | string) {
    this.location = Object.isString(location) ? null : location;
    this.url = Object.isString(location) ? location : location.display;
    this.file = Object.isString(location) ? basename(location) : location.file;
    this.folder = basename(this.file, extname(this.file)) + Resources.savedPageFolderSuffix;
    this.access = new SavedPageAccess(contents, basename(this.file));
  }

  public shownTitle(title: string): string {
    const plain = title.replace(/\p{Bidi_Control}/gu, String.empty).trim();
    if (plain.length > 0 && !plain.startsWith(Resources.savedPageScheme + ":") && SavedPageLocation.pageOf(plain) !== this.url)
      return title;
    const name = basename(this.url);
    try {
      return decodeURIComponent(name).replace(/[\p{Cc}\p{Bidi_Control}]/gu, String.empty);
    }
    catch {
      return name;
    }
  }

  public get isClosed(): boolean {
    return Object.isNull(this.location);
  }

  public forget(): void {
    this.access.end();
    this.location = null;
    this.file = basename(this.file);
  }

  public static displayOf(url: string): string {
    return new SavedPageLocation(url).display;
  }

  public static create(contents: number, url: string): SavedPageFile | null {
    return LaunchFile.addressOf(url) === url ? new SavedPageFile(contents, new SavedPageLocation(url)) : null;
  }

  public async serveAsync(request: Request, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>): Promise<Response> {
    const admitted = this.access.take(request);
    if (Object.isNull(admitted))
      return SavedPageFile.missing();
    if (admitted.resourceType === Resources.mainFrameResource) {
      const abort = new AbortController();
      const limit = waitAsync(Resources.savedPageReadLimit, abort.signal).then(() => SavedPageFile.missing());
      const read = this.readAsync([basename(this.file)], Resources.savedPageTypes.get(extname(this.file).toLowerCase()));
      const response = await Promise.race([read, limit]).finally(() => abort.abort());
      if (!response.ok) {
        this.access.end();
        this.failedRequest = admitted.id;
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

  public isFailure(id: number, url: string): boolean {
    return this.failedRequest === id && this.access.address === SavedPageLocation.pageOf(url);
  }

  public get hasFailure(): boolean {
    return !Object.isNull(this.failedRequest);
  }

  public takeFailure(): boolean {
    const failed = !Object.isNull(this.failedRequest);
    this.failedRequest = null;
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
    const location = this.location;
    if (Object.isNull(location) || Object.isUndefined(type))
      return SavedPageFile.missing();
    try {
      const root = await realpath(dirname(this.file));
      if (location !== this.location || !location.acceptsFolder(root))
        return SavedPageFile.missing();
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
        if (after.nlink !== 1n || !location.accept(root, after, parts.length === 1))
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
