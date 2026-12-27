/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewMediaFlags {
  readonly inError: boolean;
  readonly isPaused: boolean;
  readonly isMuted: boolean;
  readonly hasAudio: boolean;
  readonly isLooping: boolean;
  readonly canLoop: boolean;
  readonly isControlsVisible: boolean;
  readonly canToggleControls: boolean;
  readonly canShowPictureInPicture: boolean;
  readonly isShowingPictureInPicture: boolean;
}
