/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, ErrorHandler, type InputSignal, type Signal, computed, inject, input } from "@angular/core";

import { ButtonComponent, ButtonVariant } from "@noldova/ui.components.angular";

import { DatabaseRestoreService } from "../../services/database-restore.service.js";
import { SupportService } from "../../services/support.service.js";
import { TimeFormatService } from "../../services/time-format.service.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-module-restore",
  imports: [ButtonComponent],
  templateUrl: "./module-restore.component.html",
  styleUrl: "./module-restore.component.css"
})
export class ModuleRestoreComponent {
  private readonly restores: DatabaseRestoreService = inject(DatabaseRestoreService);
  private readonly support: SupportService = inject(SupportService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly times: TimeFormatService = inject(TimeFormatService);

  protected readonly resources: typeof Resources = Resources;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly label: Signal<string> = computed(() => Resources.formatRestoreBackup(this.times.dateTime(this.backupMadeAt())));

  public readonly moduleId: InputSignal<string> = input.required<string>();
  public readonly backupMadeAt: InputSignal<string> = input.required<string>();

  protected ask(): void {
    this.restores.ask(this.moduleId(), this.backupMadeAt());
  }

  protected openFolder(): void {
    this.support.openBackupsFolderAsync().catch((error: unknown) => this.errors.handleError(error));
  }
}
