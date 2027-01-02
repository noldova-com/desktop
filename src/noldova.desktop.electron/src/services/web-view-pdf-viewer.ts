/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IFrameNavigation } from "../interfaces/i-frame-navigation.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import { Resources } from "../resources.js";
import { WebViewFrameValues } from "./web-view-frame-values.js";

export class WebViewPdfViewer {
  private readonly waits: Map<number, (isShown: boolean) => void> = new Map();
  private documents: readonly number[] = [];
  private opening: readonly (number | null)[] = [];

  public static allowsNavigation(navigation: IFrameNavigation): boolean {
    const initiator = navigation.initiator ?? null;
    return !navigation.isMainFrame && navigation.url.startsWith(Resources.pdfViewerAddress) && !Object.isNull(initiator)
      && WebViewFrameValues.readOne(() => initiator.origin) === Resources.pdfViewerOrigin
      && WebViewFrameValues.readOne(() => navigation.frame?.parent?.frameTreeNodeId) === initiator.frameTreeNodeId;
  }

  public static isOwnRequest(request: IWebViewRequest): boolean {
    return Resources.pdfViewerAddresses.some(t => request.url.startsWith(t));
  }

  public static isDocument(request: IWebViewRequest): boolean {
    const wanted = Resources.contentTypeHeader.toLowerCase();
    const types = Object.entries(request.responseHeaders ?? {}).filter(([name]) => name.toLowerCase() === wanted).flatMap(([, values]) => values);
    return types.length > 0 && types.every(t => Resources.pdfTypePattern.test(t));
  }

  public get isWaiting(): boolean {
    return this.waits.size > 0;
  }

  public waitAsync(request: number): Promise<boolean> {
    return new Promise(resolve => this.waits.set(request, resolve));
  }

  public endWait(request: number): void {
    this.settle([request], false);
  }

  public endWaits(isShown: boolean): void {
    this.settle([...this.waits.keys()], isShown);
  }

  public noteResponse(request: IWebViewRequest): void {
    const frame = request.frame?.frameTreeNodeId;
    if (Object.isUndefined(frame) || !Resources.documentResources.includes(request.resourceType) || request.url === Resources.pdfViewerPage)
      return;
    this.opening = this.opening.filter(t => t !== frame);
    const others = this.documents.filter(t => t !== frame);
    this.documents = WebViewPdfViewer.isDocument(request) ? [...others.slice(1 - Resources.pdfDocumentLimit), frame] : others;
  }

  public takesRequest(request: IWebViewRequest, isRedirect: boolean): boolean {
    if (isRedirect || !WebViewPdfViewer.isOwnRequest(request))
      return false;
    if (!Resources.documentResources.includes(request.resourceType))
      return this.takesFile(request);
    const document = WebViewFrameValues.readOne(() => request.frame?.parent?.frameTreeNodeId);
    if (Object.isNull(document) || request.resourceType !== Resources.subFrameResource || request.url !== Resources.pdfViewerPage || !this.documents.includes(document))
      return false;
    this.documents = this.documents.filter(t => t !== document);
    return true;
  }

  public noteAdmitted(request: IWebViewRequest): void {
    if (request.url !== Resources.pdfViewerPage)
      return;
    const frame = WebViewPdfViewer.readFrame(request);
    this.opening = [...this.opening.filter(t => t !== frame).slice(1 - Resources.pdfDocumentLimit), frame];
  }

  private takesFile(request: IWebViewRequest): boolean {
    const frame = WebViewPdfViewer.readFrame(request);
    if (WebViewFrameValues.readOne(() => request.frame?.origin) !== Resources.pdfViewerOrigin)
      return !Object.isNull(frame) && this.opening.includes(frame);
    this.opening = this.opening.filter(t => t !== frame);
    return true;
  }

  private static readFrame(request: IWebViewRequest): number | null {
    return WebViewFrameValues.readOne(() => request.frame?.frameTreeNodeId);
  }

  private settle(requests: readonly number[], isShown: boolean): void {
    for (const request of requests) {
      this.waits.get(request)?.(isShown);
      this.waits.delete(request);
    }
  }
}
