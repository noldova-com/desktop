/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { IWebViewEditFlags, IWebViewMediaFlags, IWebViewMenuParams } from "@noldova/desktop.electron";

import { FakeWebViewMenuFrame } from "./fake-web-view-menu-frame.fixture.js";

export class WebViewMenuParamsFixture {
  private static readonly EDIT: IWebViewEditFlags = {
    canUndo: false, canRedo: false, canCut: false, canCopy: false, canPaste: false, canDelete: false, canSelectAll: false, canEditRichly: false
  };
  private static readonly MEDIA: IWebViewMediaFlags = {
    inError: false, isPaused: false, isMuted: false, hasAudio: false, isLooping: false, canLoop: false, isControlsVisible: false, canToggleControls: false,
    canShowPictureInPicture: false, isShowingPictureInPicture: false
  };

  public static create(params: Partial<IWebViewMenuParams> = {}, edit: Partial<IWebViewEditFlags> = {},
    media: Partial<IWebViewMediaFlags> = {}): IWebViewMenuParams {
    return {
      x: 40, y: 60, menuSourceType: "mouse", frame: new FakeWebViewMenuFrame(), pageURL: "https://example.com/", frameURL: String.empty, linkURL: String.empty, linkText: String.empty,
      srcURL: String.empty, mediaType: "none", hasImageContents: false, referrerPolicy: "strict-origin-when-cross-origin", selectionText: String.empty, isEditable: false, formControlType: "none",
      misspelledWord: String.empty, dictionarySuggestions: [], ...params,
      editFlags: { ...WebViewMenuParamsFixture.EDIT, ...edit }, mediaFlags: { ...WebViewMenuParamsFixture.MEDIA, ...media }
    };
  }
}
