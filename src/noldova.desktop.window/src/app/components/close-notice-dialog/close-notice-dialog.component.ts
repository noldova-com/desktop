/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, inject } from "@angular/core";

import { ButtonComponent, ButtonVariant, DialogComponent } from "@noldova/ui.components.angular";

import { CloseCheckService } from "../../services/close-check.service.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-close-notice-dialog",
  imports: [DialogComponent, ButtonComponent],
  templateUrl: "./close-notice-dialog.component.html",
  styleUrl: "./close-notice-dialog.component.css"
})
export class CloseNoticeDialogComponent {
  protected readonly resources: typeof Resources = Resources;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly checks: CloseCheckService = inject(CloseCheckService);
}
