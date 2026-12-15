/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FakePrintDocument extends EventTarget {
  public readonly commands: string[] = [];

  public get readyState(): string {
    return "complete";
  }

  public createElement(): EventTarget {
    return new EventTarget();
  }

  public execCommand(command: string): boolean {
    this.commands.push(command);
    return true;
  }
}
