/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class WebViewDownloadSource {
  public readonly contentsId: number | null;

  public constructor(contents: { readonly id: number } | null | undefined) {
    this.contentsId = contents?.id ?? null;
  }
}
