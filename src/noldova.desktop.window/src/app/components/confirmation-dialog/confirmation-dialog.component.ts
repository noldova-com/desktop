/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, inject } from "@angular/core";

import { ButtonComponent, ButtonVariant, DialogComponent, DialogDescriptionDirective } from "@noldova/ui.components.angular";

import { ConfirmationService } from "../../services/confirmation.service.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-confirmation-dialog",
  imports: [ButtonComponent, DialogComponent, DialogDescriptionDirective],
  templateUrl: "./confirmation-dialog.component.html",
  styleUrl: "./confirmation-dialog.component.css"
})
export class ConfirmationDialogComponent {
  protected readonly resources: typeof Resources = Resources;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly confirmations: ConfirmationService = inject(ConfirmationService);
}
