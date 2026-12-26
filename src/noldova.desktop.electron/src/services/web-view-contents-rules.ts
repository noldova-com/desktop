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
import { Resources } from "../resources.js";
import { WebViewFileRule } from "./web-view-file-rule.js";
import type { WebViewPrintGuard } from "./web-view-print-guard.js";
import type { WebViewPrivacyGuard } from "./web-view-privacy-guard.js";
import { WebViewTransportRule } from "./web-view-transport-rule.js";

export class WebViewContentsRules {
  public static listen(contents: IWebViewContents, refuse: (request: string) => void): void {
    const prevent = (event: IPreventableEvent, request: string): void => {
      event.preventDefault();
      refuse(request);
    };
    contents.setWebRTCIPHandlingPolicy(Resources.webViewRtcPolicy);
    contents.on(Resources.willAttachWebviewEvent, event => prevent(event, Resources.nestedViewRequest));
    contents.on(Resources.certificateErrorEvent, () => refuse(Resources.certificateRequest));
    contents.on(Resources.selectClientCertificateEvent, (event, _url, _list, callback) => {
      prevent(event, Resources.certificateRequest);
      callback();
    });
    contents.on(Resources.loginEvent, (event, _details, _info, callback) => {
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
    await contents.debugger.sendCommand(Resources.pageEnableMethod, {});
    await privacyGuard.attachAsync(contents);
    await Promise.all([WebViewFileRule.refuseChoosersAsync(contents), WebViewTransportRule.removeAsync(contents), WebViewFileRule.refuseDropsAsync(contents, noteDrops)]);
  }
}
