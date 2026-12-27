/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FakeVideo } from "./fake-video.fixture.js";

export class FakeMutationObserver {
  private readonly deliver: () => void;
  private readonly records: string[] = [];
  private video: FakeVideo | null = null;

  public constructor(deliver: () => void) {
    this.deliver = deliver;
  }

  public observe(video: unknown, options: { readonly attributeFilter: readonly string[] }): void {
    if (!(video instanceof FakeVideo))
      throw new TypeError("not a video");
    this.video = video;
    video.onForbid = isLate => {
      this.records.push(...options.attributeFilter);
      if (!isLate && this.takeRecords().includes("disablepictureinpicture"))
        this.deliver();
    };
  }

  public disconnect(): void {
    this.records.length = 0;
    if (this.video !== null)
      this.video.onForbid = null;
    this.video = null;
  }

  public takeRecords(): readonly string[] {
    return this.records.splice(0);
  }
}
