/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";

import type { IPreventableEvent } from "../interfaces/i-preventable-event.js";
import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { WebViewCertificateRefusal } from "../models/web-view-certificate-refusal.js";
import { WebViewSignInRequest } from "../models/web-view-sign-in-request.js";
import { Resources } from "../resources.js";
import { WebViewAbsentRule } from "./web-view-absent-rule.js";
import { WebViewFileRule } from "./web-view-file-rule.js";
import type { WebViewPrintGuard } from "./web-view-print-guard.js";
import type { WebViewPrivacyGuard } from "./web-view-privacy-guard.js";

export class WebViewContentsRules {
  public static listen(contents: IWebViewContents, refuse: (request: string) => void,
    judge: (refusal: WebViewCertificateRefusal, isMainFrame: boolean) => Promise<boolean> | boolean = () => false,
    askSignIn: (request: WebViewSignInRequest, answer: (name?: string, password?: string) => void) => boolean = () => false): void {
    const prevent = (event: IPreventableEvent, request: string): void => {
      event.preventDefault();
      refuse(request);
    };
    contents.setWebRTCIPHandlingPolicy(Resources.webViewRtcPolicy);
    contents.on(Resources.willAttachWebviewEvent, event => prevent(event, Resources.nestedViewRequest));
    contents.on(Resources.certificateErrorEvent, (event, url, error, certificate, callback, isMainFrame = false) => {
      const refusal = WebViewCertificateRefusal.read(url, error, certificate);
      const judgement = !Object.isNull(refusal) && judge(refusal, isMainFrame);
      if (judgement === false) {
        refuse(Resources.certificateRequest);
        return;
      }
      event.preventDefault();
      if (judgement === true) {
        callback(true);
        return;
      }
      void judgement.then(isTrusted => {
        if (!isTrusted)
          refuse(Resources.certificateRequest);
        callback(isTrusted);
      });
    });
    contents.on(Resources.selectClientCertificateEvent, (event, _url, _list, callback) => {
      prevent(event, Resources.certificateRequest);
      callback();
    });
    contents.on(Resources.loginEvent, (event, details, info, callback) => {
      const request = WebViewSignInRequest.read(details, info);
      if (!Object.isNull(request) && askSignIn(request, callback)) {
        event.preventDefault();
        return;
      }
      prevent(event, Resources.authenticationRequest);
      callback();
    });
  }

  public static attach(contents: IWebViewContents): void {
    if (!contents.debugger.isAttached())
      contents.debugger.attach(Resources.webViewProtocolVersion);
  }

  public static async startAsync(contents: IWebViewContents, printGuard: WebViewPrintGuard, privacyGuard: WebViewPrivacyGuard, noteDrops: (reason: string) => void): Promise<void> {
    printGuard.start(contents);
    await Promise.all([contents.debugger.sendCommand(Resources.pageEnableMethod, {}), privacyGuard.attachAsync(contents),
      WebViewFileRule.refuseChoosersAsync(contents), WebViewAbsentRule.removeAsync(contents), WebViewFileRule.refuseDropsAsync(contents, noteDrops)]);
  }
}
