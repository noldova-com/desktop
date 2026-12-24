/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, inject } from "@angular/core";

import { ButtonComponent, ButtonVariant, DialogComponent, DialogDescriptionDirective } from "@noldova/ui.components.angular";

import { ProductName } from "../../models/product-name.js";
import { UpdateFailureService } from "../../services/update-failure.service.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-update-failure-dialog",
  imports: [ButtonComponent, DialogComponent, DialogDescriptionDirective],
  templateUrl: "./update-failure-dialog.component.html",
  styleUrl: "./update-failure-dialog.component.css"
})
export class UpdateFailureDialogComponent {
  protected readonly resources: typeof Resources = Resources;
  protected readonly productName: string = ProductName.current;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly failures: UpdateFailureService = inject(UpdateFailureService);
}
