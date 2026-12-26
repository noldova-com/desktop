/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, type InputSignal, type Signal, computed, inject, input } from "@angular/core";

import { ProductName } from "../../models/product-name.js";
import { ModuleStatusService } from "../../services/module-status.service.js";
import { PreloadBridgeService } from "../../services/preload-bridge.service.js";
import { WindowPartHostService } from "../../services/window-part-host.service.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-empty-window",
  templateUrl: "./empty-window.component.html",
  styleUrl: "./empty-window.component.css"
})
export class EmptyWindowComponent {
  private readonly statuses: ModuleStatusService = inject(ModuleStatusService);
  private readonly parts: WindowPartHostService = inject(WindowPartHostService);

  protected readonly resources: typeof Resources = Resources;
  protected readonly productName: string = ProductName.current;
  protected readonly isContentMissing: Signal<boolean> = computed(() => this.hasFailed() || this.parts.isContentMissing());
  protected readonly hasNoModules: Signal<boolean> = computed(() => this.statuses.modules().length === 0);
  protected readonly advice: string = Resources.formatContentMissingAdvice(ProductName.current, inject(PreloadBridgeService).isManyWindows);

  public readonly hasFailed: InputSignal<boolean> = input<boolean>(false);
}
