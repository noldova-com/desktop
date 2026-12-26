/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FakePrintElement } from "./fake-print-element.fixture.js";

export class FakePrintDocument extends EventTarget {
  public readonly commands: string[] = [];
  public hidden: boolean = false;
  public exits: number = 0;

  public get readyState(): string {
    return "complete";
  }

  public createElement(): FakePrintElement {
    return new FakePrintElement();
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
