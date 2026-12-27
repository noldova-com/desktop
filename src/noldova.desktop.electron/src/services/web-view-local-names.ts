/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { isIP } from "node:net";

import "@noldova/context.core";

import { Resources } from "../resources.js";

export class WebViewLocalNames {
  public static covers(url: URL): boolean {
    const host = url.hostname.toLowerCase().replace(Resources.webViewBracketsPattern, String.empty).replace(Resources.webViewTrailingDotPattern, String.empty);
    if (host.length === 0 || isIP(host) !== 0 || host === Resources.webViewLoopbackName || host.endsWith(Resources.webViewLoopbackSuffix))
      return false;
    return !host.includes(Resources.webViewHostSeparator) || Resources.webViewLocalNameSuffixes.some(t => host.endsWith(t));
  }
}
