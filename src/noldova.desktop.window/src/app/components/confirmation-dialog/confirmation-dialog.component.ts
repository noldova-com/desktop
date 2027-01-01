/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, type Signal, computed, inject } from "@angular/core";

import { ButtonComponent, ButtonVariant, DialogComponent, DialogDescriptionDirective, TooltipDirective } from "@noldova/ui.components.angular";

import { FreshKeysDirective } from "../../directives/fresh-keys.directive.js";
import type { Confirmation } from "../../models/confirmation.js";
import { ConfirmationService } from "../../services/confirmation.service.js";
import { ListedConfirmation } from "../../models/listed-confirmation.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-confirmation-dialog",
  imports: [ButtonComponent, DialogComponent, DialogDescriptionDirective, TooltipDirective],
  templateUrl: "./confirmation-dialog.component.html",
  styleUrl: "./confirmation-dialog.component.css",
  hostDirectives: [FreshKeysDirective]
})
export class ConfirmationDialogComponent {
  private readonly confirmations: ConfirmationService = inject(ConfirmationService);
  private readonly asked: Confirmation | null = this.confirmations.question();

  protected readonly resources: typeof Resources = Resources;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly question: Signal<Confirmation | null> = computed(() => this.confirmations.question() === this.asked ? this.asked : null);
  protected readonly listed: Signal<ListedConfirmation | null> = computed(() => {
    const question = this.question();
    return question instanceof ListedConfirmation ? question : null;
  });

  protected answer(isConfirmed: boolean): void {
    this.confirmations.answer(isConfirmed, this.asked);
  }
}
