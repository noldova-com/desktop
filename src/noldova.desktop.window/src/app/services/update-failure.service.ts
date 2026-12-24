/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DialogRef } from "@angular/cdk/dialog";
import { Injectable, type Signal, type WritableSignal, inject, signal } from "@angular/core";

import "@noldova/context.core";
import { DialogService } from "@noldova/ui.components.angular";

import { UpdateFailureDialogComponent } from "../components/update-failure-dialog/update-failure-dialog.component.js";
import { UpdateAction } from "../enums/update-action.js";
import { Resources } from "../../resources.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { UpdateService } from "./update.service.js";

@Injectable({ providedIn: "root" })
export class UpdateFailureService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly updates: UpdateService = inject(UpdateService);
  private readonly reasonValue: WritableSignal<string> = signal(String.empty);
  private dialog: DialogRef<unknown, UpdateFailureDialogComponent> | null = null;

  public readonly reason: Signal<string> = this.reasonValue.asReadonly();

  public listen(): () => void {
    return this.bridge.onUpdateFailure(t => this.show(t));
  }

  public tryAgain(): void {
    this.close();
    this.updates.act(this.updates.state().canRestart ? UpdateAction.Restart : UpdateAction.Check);
  }

  public close(): void {
    this.dialog?.close();
    this.dialog = null;
  }

  private show(reason: string): void {
    this.reasonValue.set(reason);
    this.dialog ??= this.dialogs.open(UpdateFailureDialogComponent, Resources.updateRetryFocusSelector);
  }
}
