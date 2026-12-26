/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DialogRef } from "@angular/cdk/dialog";
import type { ComponentRef } from "@angular/core";

import type { IWindowDialog } from "../interfaces/i-window-dialog.js";

export class WindowDialog<T> implements IWindowDialog<T> {
  private readonly dialog: DialogRef<unknown, T>;

  public readonly componentRef: ComponentRef<T> | null;
  public readonly closed: Promise<void>;

  public constructor(dialog: DialogRef<unknown, T>) {
    this.dialog = dialog;
    this.componentRef = dialog.componentRef;
    this.closed = new Promise(resolve => {
      dialog.closed.subscribe(() => resolve());
    });
  }

  public close(): void {
    this.dialog.close();
  }
}
