/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, type Signal, computed, inject } from "@angular/core";

import "@noldova/context.core";
import { ButtonComponent, ButtonVariant, DialogComponent } from "@noldova/ui.components.angular";

import { DatabaseRestoreService } from "../../services/database-restore.service.js";
import { TimeFormatService } from "../../services/time-format.service.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-restore-dialog",
  imports: [ButtonComponent, DialogComponent],
  templateUrl: "./restore-dialog.component.html",
  styleUrl: "./restore-dialog.component.css"
})
export class RestoreDialogComponent {
  private readonly times: TimeFormatService = inject(TimeFormatService);

  protected readonly resources: typeof Resources = Resources;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly restores: DatabaseRestoreService = inject(DatabaseRestoreService);
  protected readonly text: Signal<string> = computed(() => {
    const question = this.restores.question();
    return Object.isNull(question) ? String.empty : Resources.formatRestoreText(question.displayName, this.times.dateTime(question.backupMadeAt));
  });

  protected restore(): void {
    void this.restores.restoreAsync();
  }
}
