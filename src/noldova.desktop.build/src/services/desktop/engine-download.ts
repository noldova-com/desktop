/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import "@noldova/context.core";

import { BuildException } from "../../exceptions/build.exception.ts";
import { NamedEngine } from "../../models/packages/named-engine.ts";
import { ResponseBody } from "../../models/response-body.ts";
import { Resources } from "../../resources.ts";
import { FileErrors } from "../files/file-errors.ts";
import { ContentHash } from "../packages/content-hash.ts";
import { RetriedDownload } from "../processes/retried-download.ts";

export class EngineDownload {
  private readonly address: string;
  private readonly checksum: string;
  private readonly download: typeof fetch;
  private readonly pauses: readonly number[];
  private readonly sizeLimit: number;

  public constructor(address: string, checksum: string, download: typeof fetch = fetch, pauses: readonly number[] = Resources.electronRetryPauses,
    sizeLimit: number = Resources.engineSizeLimit) {
    this.address = address;
    this.checksum = checksum;
    this.download = download;
    this.pauses = pauses;
    this.sizeLimit = sizeLimit;
  }

  public async runAsync(output: Writable): Promise<Buffer> {
    let data: Buffer = Buffer.alloc(0);
    const subject = Resources.formatEngineSubject(this.address);
    await RetriedDownload.runWithPausesAsync(subject, output, async () => {
      try {
        const response = await this.followAsync(AbortSignal.timeout(Resources.downloadAttemptTimeout));
        if (response.ok) {
          data = await this.readAsync(response);
          return null;
        }
        await ResponseBody.letGoAsync(response);
        if (response.status >= Resources.httpServerErrorStatus || Resources.downloadRetriedStatuses.includes(response.status))
          return Resources.formatHttpStatus(response.status);
        throw new BuildException(Resources.formatEngineStatus(this.address, response.status));
      }
      catch (error) {
        if (error instanceof BuildException)
          throw error;
        const failure = EngineDownload.describe(error);
        if (Resources.downloadPermanentPattern.test(failure))
          throw new BuildException(Resources.formatDownloadNotRetried(subject, failure));
        return failure;
      }
    }, this.pauses, (attempt, delay, failure) => Resources.formatElectronRetry(attempt, delay, failure, subject));
    const found = ContentHash.ofBytes(data);
    if (found !== this.checksum)
      throw new BuildException(Resources.formatEngineChecksumWrong(this.address, this.checksum, found));
    return data;
  }

  private async followAsync(signal: AbortSignal): Promise<Response> {
    let address = this.address;
    for (let redirects = 0; redirects <= Resources.engineRedirectLimit; redirects++) {
      const response = await this.download(address, { redirect: Resources.feedRedirectMode, signal });
      const location = response.headers.get(Resources.locationHeader);
      if (!Resources.redirectStatuses.includes(response.status) || Object.isNull(location))
        return response;
      await ResponseBody.letGoAsync(response);
      const next = URL.canParse(location, address) ? new URL(location, address).href : location;
      if (!NamedEngine.isSecure(next))
        throw new BuildException(Resources.formatEngineRedirectRefused(this.address));
      address = next;
    }
    throw new BuildException(Resources.formatEngineRedirectsTooMany(this.address, Resources.engineRedirectLimit));
  }

  private async readAsync(response: Response): Promise<Buffer> {
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body ?? []) {
      size += chunk.length;
      if (size > this.sizeLimit)
        throw new BuildException(Resources.formatEngineTooLarge(this.address, this.sizeLimit));
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  private static describe(error: unknown): string {
    const code = FileErrors.codeOf(error instanceof Error ? error.cause : null);
    return String.isNullOrEmpty(code) ? String(error) : `${String(error)} (${code})`;
  }
}
