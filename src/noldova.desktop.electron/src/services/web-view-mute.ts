/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class WebViewMute {
  private readonly followers: Set<() => void> = new Set();
  private isOn: boolean;

  public constructor(isOn: boolean = false) {
    this.isOn = isOn;
  }

  public get isMuted(): boolean {
    return this.isOn;
  }

  public set(isMuted: boolean): void {
    if (this.isOn === isMuted)
      return;
    this.isOn = isMuted;
    for (const follow of this.followers)
      follow();
  }

  public follow(follower: () => void): () => void {
    this.followers.add(follower);
    return () => void this.followers.delete(follower);
  }
}
