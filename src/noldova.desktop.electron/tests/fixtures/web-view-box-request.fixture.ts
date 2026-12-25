/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type IWebViewBoxRequest, WebViewBoxKind } from "@noldova/desktop.electron";

export class WebViewBoxRequestFixture implements IWebViewBoxRequest {
  public static readonly PAGE: string = "https://example.com";

  public readonly kind: WebViewBoxKind;
  public readonly text: string = "Go on?";
  public readonly preset: string;
  public readonly origin: string | null;
  public readonly isMainFrame: boolean;

  public constructor(kind: WebViewBoxKind = WebViewBoxKind.Confirm, origin: string | null = WebViewBoxRequestFixture.PAGE, isMainFrame: boolean = true, preset: string = String.empty) {
    this.kind = kind;
    this.origin = origin;
    this.isMainFrame = isMainFrame;
    this.preset = preset;
  }
}
