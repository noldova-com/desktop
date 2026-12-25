/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, ErrorHandler, type InputSignal, inject, input } from "@angular/core";

import "@noldova/context.core";
import { ButtonComponent, ButtonVariant } from "@noldova/ui.components.angular";

import { BuildTokens } from "../../models/build-tokens.js";
import { ProductName } from "../../models/product-name.js";
import { PreloadBridgeService } from "../../services/preload-bridge.service.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-sites-notice",
  imports: [ButtonComponent],
  templateUrl: "./sites-notice.component.html",
  styleUrl: "./sites-notice.component.css",
  host: { "role": "region", "[attr.aria-label]": "resources.sitesClosedTitle" }
})
export class SitesNoticeComponent {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);

  protected readonly resources: typeof Resources = Resources;
  protected readonly productName: string = ProductName.current;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly releases: string | null = inject(BuildTokens.about).releases;

  public readonly offersDebianPackage: InputSignal<boolean> = input.required<boolean>();

  protected openReleases(address: string): void {
    this.bridge.openLinkAsync(address).catch((error: unknown) => this.errors.handleError(error));
  }

  protected openSites(): void {
    this.bridge.openSites();
  }
}
