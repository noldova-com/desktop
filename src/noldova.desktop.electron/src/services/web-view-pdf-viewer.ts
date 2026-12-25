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

export class WebViewPdfViewer {
  private documents: readonly number[] = [];

  public static allowsNavigation(navigation: IFrameNavigation): boolean {
    const initiator = navigation.initiator;
    return !navigation.isMainFrame && navigation.url.startsWith(Resources.pdfViewerAddress) && initiator?.origin === Resources.pdfViewerOrigin
      && navigation.frame?.parent?.frameTreeNodeId === initiator.frameTreeNodeId;
  }

  public static isOwnRequest(request: IWebViewRequest): boolean {
    return Resources.pdfViewerAddresses.some(t => request.url.startsWith(t));
  }

  public noteResponse(request: IWebViewRequest): void {
    const frame = request.frame?.frameTreeNodeId;
    if (Object.isUndefined(frame) || !Resources.documentResources.includes(request.resourceType))
      return;
    const others = this.documents.filter(t => t !== frame);
    this.documents = WebViewPdfViewer.isDocument(request) ? [...others.slice(1 - Resources.pdfDocumentLimit), frame] : others;
  }

  public takesRequest(request: IWebViewRequest, isRedirect: boolean): boolean {
    if (isRedirect || !WebViewPdfViewer.isOwnRequest(request))
      return false;
    if (!Resources.documentResources.includes(request.resourceType))
      return request.frame?.origin === Resources.pdfViewerOrigin;
    const document = request.frame?.parent?.frameTreeNodeId;
    if (Object.isUndefined(document) || request.resourceType !== Resources.subFrameResource || request.url !== Resources.pdfViewerPage || !this.documents.includes(document))
      return false;
    this.documents = this.documents.filter(t => t !== document);
    return true;
  }

  private static isDocument(request: IWebViewRequest): boolean {
    return Object.entries(request.responseHeaders ?? {}).some(([name, values]) => name.toLowerCase() === Resources.contentTypeHeader.toLowerCase()
      && values.some(t => Resources.pdfTypePattern.test(t)));
  }
}
