/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FakeVideoEvent } from "./fake-video-event.fixture.js";

export class FakeVideoWindow extends EventTarget {
  private readonly heard: Map<string, Set<(event: FakeVideoEvent) => void>> = new Map();

  public override addEventListener(name: string, listener: (event: FakeVideoEvent) => void): void {
    this.heard.set(name, (this.heard.get(name) ?? new Set()).add(listener));
  }

  public get heardNames(): readonly string[] {
    return [...this.heard.keys()];
  }

  public forget(): void {
    this.heard.clear();
  }

  public tell(name: string, target: object = this, isTrusted: boolean = true, key?: string): void {
    for (const listener of [...this.heard.get(name) ?? []])
      listener(new FakeVideoEvent(target, isTrusted, name, key));
  }
}
