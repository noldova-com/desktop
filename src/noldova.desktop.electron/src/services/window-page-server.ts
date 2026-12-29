/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, realpath } from "node:fs/promises";
import path from "node:path";

import type { CustomScheme } from "electron";

import "@noldova/context.core";

import type { IWindowSession } from "../interfaces/i-window-session.js";
import { Resources } from "../resources.js";

export class WindowPageServer {
  public static readonly scheme: CustomScheme = {
    scheme: Resources.windowPageScheme,
    privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true }
  };

  private readonly folder: string;
  private readonly log: (line: string) => void;
  private refusedCount: number = 0;

  public constructor(folder: string, log: (line: string) => void) {
    this.folder = folder;
    this.log = log;
  }

  public get refused(): number {
    return this.refusedCount;
  }

  public serveOn(session: IWindowSession): void {
    if (!session.protocol.isProtocolHandled(Resources.windowPageScheme))
      session.protocol.handle(Resources.windowPageScheme, t => this.serveAsync(t));
  }

  public async serveAsync(request: Request): Promise<Response> {
    const address = new URL(request.url);
    if (address.host !== Resources.windowPageHost)
      return this.refuse(null, Resources.windowPageOtherHost);
    if (Resources.windowPageEscapePattern.test(address.pathname))
      return this.refuse(null, Resources.windowPageEscape);
    const segments = WindowPageServer.segmentsOf(address.pathname);
    if (Object.isNull(segments))
      return this.refuse(null, Resources.windowPageUndecoded);
    if (segments.some(t => Resources.windowPageBadSegments.includes(t)))
      return this.refuse(null, Resources.windowPageBadSegment);
    const root = await realpath(this.folder).catch(() => null);
    if (Object.isNull(root))
      return this.refuse(null, Resources.windowPageNoFolder);
    const file = await realpath(path.join(this.folder, ...segments)).catch(() => null);
    if (Object.isNull(file))
      return this.refuse(null, Resources.windowPageNoFile);
    if (!file.startsWith(`${root}${path.sep}`))
      return this.refuse(null, Resources.windowPageOutside);
    const name = path.relative(root, file).split(path.sep).join(Resources.urlSeparator);
    if (request.method !== Resources.getMethod)
      return this.refuse(name, Resources.windowPageNotGet);
    if (address.search !== String.empty)
      return this.refuse(name, Resources.windowPageQuery);
    const bytes = await readFile(file).catch(() => null);
    if (Object.isNull(bytes))
      return this.refuse(name, Resources.windowPageUnread);
    const mediaType = Resources.windowPageMediaTypes[path.extname(file).toLowerCase()] ?? Resources.unknownMediaType;

    return new Response(new Uint8Array(bytes), { headers: { ...Resources.windowPageHeaders, [Resources.contentTypeHeader]: mediaType } });
  }

  private static segmentsOf(pathname: string): readonly string[] | null {
    try {
      return pathname.slice(1).split(Resources.urlSeparator).map(t => decodeURIComponent(t));
    }
    catch {
      return null;
    }
  }

  private refuse(name: string | null, reason: string): Response {
    this.refusedCount += 1;
    this.log(Resources.formatWindowPageRefused(name, reason));
    return new Response(null, { status: Resources.notFoundStatus, headers: Resources.windowPageHeaders });
  }
}
