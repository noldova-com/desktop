/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewCacheUse {
  private isLetGo: boolean = false;
  private isMarked: boolean = false;
  private isAnswered: boolean = false;
  private isAllowed: boolean = false;

  public readonly address: string;

  public constructor(address: string) {
    this.address = address;
  }

  public get wasSent(): boolean {
    return this.isLetGo;
  }

  public get goesPastCache(): boolean {
    return this.isMarked;
  }

  public get hasAnswer(): boolean {
    return this.isAnswered;
  }

  public get hasPassed(): boolean {
    return this.isAllowed;
  }

  public send(goesPastCache: boolean): void {
    this.isMarked = goesPastCache;
    this.isLetGo = true;
  }

  public answer(): void {
    this.isAnswered = true;
  }

  public pass(): void {
    this.isAllowed = true;
  }
}
