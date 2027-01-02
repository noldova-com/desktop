/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IContextMenuParams } from "./i-context-menu-params.js";
import type { IWebViewEditFlags } from "./i-web-view-edit-flags.js";
import type { IWebViewMediaFlags } from "./i-web-view-media-flags.js";
import type { IWebViewMenuFrame } from "./i-web-view-menu-frame.js";

export interface IWebViewMenuParams extends IContextMenuParams {
  readonly frame: IWebViewMenuFrame | null;
  readonly pageURL: string;
  readonly frameURL: string;
  readonly linkURL: string;
  readonly linkText: string;
  readonly srcURL: string;
  readonly mediaType: string;
  readonly hasImageContents: boolean;
  readonly referrerPolicy: unknown;
  readonly selectionText: string;
  readonly isEditable: boolean;
  readonly formControlType: string;
  readonly editFlags: IWebViewEditFlags;
  readonly mediaFlags: IWebViewMediaFlags;
}
