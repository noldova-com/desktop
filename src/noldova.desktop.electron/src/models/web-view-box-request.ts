/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { WebViewBoxKind } from "../enums/web-view-box-kind.js";
import type { IWebViewBoxRequest } from "../interfaces/i-web-view-box-request.js";
import type { IWebViewDialog } from "../interfaces/i-web-view-dialog.js";
import { WebViewFrameValues } from "../services/web-view-frame-values.js";

export class WebViewBoxRequest implements IWebViewBoxRequest {
  public readonly kind: WebViewBoxKind;
  public readonly text: string;
  public readonly preset: string;
  public readonly origin: string | null;
  public readonly isMainFrame: boolean;

  public constructor(kind: WebViewBoxKind, dialog: IWebViewDialog, mainFrameId: number) {
    this.kind = kind;
    this.text = dialog.messageText;
    this.preset = dialog.defaultPromptText;
    this.origin = WebViewFrameValues.readOne(() => dialog.frame?.origin);
    this.isMainFrame = dialog.frame?.frameTreeNodeId === mainFrameId;
  }
}
