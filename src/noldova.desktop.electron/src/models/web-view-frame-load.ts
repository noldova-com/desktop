/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";

export class WebViewFrameLoad {
  private request: IWebViewRequest | null = null;
  private hasDocument: boolean = false;
  private isDownload: boolean = false;

  public get isLoading(): boolean {
    return !this.isDownload;
  }

  public ask(request: IWebViewRequest): void {
    this.request = request;
  }

  public noteDocument(): void {
    this.hasDocument = true;
    this.isDownload = false;
  }

  public noteDownload(): void {
    this.isDownload = true;
  }

  public isOf(request: number): boolean {
    return this.request?.id === request;
  }

  public mayDownload(url: string): boolean {
    return !this.hasDocument && !this.isDownload && this.request?.url === url;
  }
}
