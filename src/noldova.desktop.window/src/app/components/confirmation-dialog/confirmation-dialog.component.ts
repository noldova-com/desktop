/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, type Signal, computed, inject } from "@angular/core";

import { ButtonComponent, ButtonVariant, DialogComponent, DialogDescriptionDirective, TooltipDirective } from "@noldova/ui.components.angular";

import { ConfirmationService } from "../../services/confirmation.service.js";
import { ListedConfirmation } from "../../models/listed-confirmation.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-confirmation-dialog",
  imports: [ButtonComponent, DialogComponent, DialogDescriptionDirective, TooltipDirective],
  templateUrl: "./confirmation-dialog.component.html",
  styleUrl: "./confirmation-dialog.component.css"
})
export class ConfirmationDialogComponent {
  protected readonly resources: typeof Resources = Resources;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly confirmations: ConfirmationService = inject(ConfirmationService);
  protected readonly listed: Signal<ListedConfirmation | null> = computed(() => {
    const question = this.confirmations.question();
    return question instanceof ListedConfirmation ? question : null;
  });
}
