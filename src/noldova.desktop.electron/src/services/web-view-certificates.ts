/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import type { IWebViewSession } from "../interfaces/i-web-view-session.js";
import type { WebViewCertificateRefusal } from "../models/web-view-certificate-refusal.js";
import { Resources } from "../resources.js";
import type { WebViewCertificateBook } from "./web-view-certificate-book.js";

export class WebViewCertificates {
  private readonly book: WebViewCertificateBook;
  private readonly session: IWebViewSession;
  private judged: WebViewCertificateRefusal | null = null;
  private refused: WebViewCertificateRefusal | null = null;
  private shown: WebViewCertificateRefusal | null = null;
  private questionCount: number = 0;

  public constructor(book: WebViewCertificateBook, session: IWebViewSession) {
    this.book = book;
    this.session = session;
  }

  public async judgePageAsync(refusal: WebViewCertificateRefusal): Promise<boolean> {
    this.judged = refusal;
    const isStrict = await this.isStrictAsync(refusal.host);
    if (this.judged !== refusal)
      return false;
    this.judged = null;
    if (!isStrict && refusal.mayOpen && this.book.accepts(refusal))
      return true;
    this.refused = isStrict ? refusal.asStrict() : refusal;
    return false;
  }

  public takesRequest(refusal: WebViewCertificateRefusal, page: string): boolean {
    return refusal.mayOpen && URL.parse(page)?.origin === refusal.site && this.book.accepts(refusal);
  }

  public describeFailure(address: string, isShown: boolean): JsonObject {
    const refusal = this.refused;
    this.refused = null;
    if (Object.isNull(refusal) || URL.parse(address)?.origin !== refusal.site)
      return {};
    const isAsked = isShown && refusal.mayOpen;
    this.shown = isAsked ? refusal : null;
    this.questionCount += 1;
    return {
      [Resources.certificateField]: refusal.problem,
      ...refusal.isStrict ? { [Resources.isStrictField]: true } : {},
      ...isAsked ? { [Resources.idField]: String(this.questionCount) } : {}
    };
  }

  public accept(question: string): boolean {
    const refusal = this.shown;
    if (Object.isNull(refusal) || question !== String(this.questionCount))
      return false;
    this.shown = null;
    this.book.accept(refusal);
    return true;
  }

  public leave(): void {
    this.judged = null;
    this.refused = null;
    this.shown = null;
  }

  public isUntrusted(address: string): boolean {
    return this.book.wasOpened(URL.parse(address)?.origin ?? String.empty);
  }

  private async isStrictAsync(host: string): Promise<boolean> {
    try {
      return await this.session.refusesUntrustedAsync?.(host) ?? true;
    }
    catch {
      return true;
    }
  }
}
