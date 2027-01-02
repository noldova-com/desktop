/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewMenuParams } from "../interfaces/i-web-view-menu-params.js";
import { Resources } from "../resources.js";

export class WebViewPicture {
  public static findAddress(params: IWebViewMenuParams): string | null {
    const isKnown = Resources.pictureSchemes.includes(URL.parse(params.srcURL)?.protocol ?? String.empty);
    return params.mediaType === Resources.pictureMedia && params.hasImageContents && isKnown ? params.srcURL : null;
  }

  public static isWholeDocument(params: IWebViewMenuParams): boolean {
    return params.hasImageContents && params.srcURL === (params.frameURL.length === 0 ? params.pageURL : params.frameURL);
  }
}
