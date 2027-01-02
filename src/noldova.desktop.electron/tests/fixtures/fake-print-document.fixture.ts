/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FakePrintElement } from "./fake-print-element.fixture.js";

export class FakePrintDocument extends EventTarget {
  private readonly heard: (readonly [string, EventListenerOrEventListenerObject | null, boolean | AddEventListenerOptions | undefined])[] = [];
  private readonly elements: FakePrintElement[] = [];
  public readonly commands: string[] = [];
  public isDeaf: boolean;
  public isHidden: boolean = false;
  public isLoading: boolean = false;
  public exits: number = 0;
  public pictureInPictureElement: object | null = null;

  public constructor(isDeaf: boolean = false) {
    super();
    this.isDeaf = isDeaf;
  }

  public get readyState(): string {
    return this.isLoading ? "loading" : "complete";
  }

  public get hidden(): boolean {
    return this.isHidden;
  }

  public override addEventListener(name: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
    this.heard.push([name, listener, options]);
    super.addEventListener(name, listener, options);
  }

  public forget(): void {
    for (const [name, listener, options] of this.heard.splice(0))
      super.removeEventListener(name, listener, options);
  }

  public createElement(): FakePrintElement {
    const element = new FakePrintElement();
    element.isLeft = this.isDeaf;
    this.elements.push(element);
    return element;
  }

  public adoptNode(element: FakePrintElement): FakePrintElement {
    element.isLeft = this.isDeaf;
    return element;
  }

  public replace(): void {
    for (const element of this.elements)
      element.isLeft = true;
  }

  public exitPictureInPicture(): Promise<void> {
    this.exits += 1;
    return Promise.resolve();
  }

  public execCommand(command: string): boolean {
    this.commands.push(command);
    return true;
  }
}
