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

  public constructor(folder: string, log: (line: string) => void) {
    this.folder = folder;
    this.log = log;
  }

  public serveOn(session: IWindowSession): void {
    if (!session.protocol.isProtocolHandled(Resources.windowPageScheme))
      session.protocol.handle(Resources.windowPageScheme, t => this.serveAsync(t));
  }

  public async serveAsync(request: Request): Promise<Response> {
    const address = new URL(request.url);
    if (request.method !== Resources.getMethod)
      return this.refuse(request, Resources.windowPageNotGet);
    if (address.host !== Resources.windowPageHost)
      return this.refuse(request, Resources.windowPageOtherHost);
    if (address.search !== String.empty)
      return this.refuse(request, Resources.windowPageQuery);
    if (Resources.windowPageEscapePattern.test(address.pathname))
      return this.refuse(request, Resources.windowPageEscape);
    const segments = WindowPageServer.segmentsOf(address.pathname);
    if (Object.isNull(segments))
      return this.refuse(request, Resources.windowPageUndecoded);
    if (segments.some(t => Resources.windowPageBadSegments.includes(t)))
      return this.refuse(request, Resources.windowPageBadSegment);
    const root = await realpath(this.folder).catch(() => null);
    if (Object.isNull(root))
      return this.refuse(request, Resources.windowPageNoFolder);
    const file = await realpath(path.join(this.folder, ...segments)).catch(() => null);
    if (Object.isNull(file))
      return this.refuse(request, Resources.windowPageNoFile);
    if (!file.startsWith(`${root}${path.sep}`))
      return this.refuse(request, Resources.windowPageOutside);
    const bytes = await readFile(file).catch(() => null);
    if (Object.isNull(bytes))
      return this.refuse(request, Resources.windowPageUnread);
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

  private refuse(request: Request, reason: string): Response {
    this.log(Resources.formatWindowPageRefused(request.method, request.url, reason));
    return new Response(null, { status: Resources.notFoundStatus, headers: Resources.windowPageHeaders });
  }
}
