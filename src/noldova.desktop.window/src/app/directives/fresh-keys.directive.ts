/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Directive } from "@angular/core";

import { Resources } from "../../resources.js";

@Directive({
  selector: "[nolFreshKeys]",
  host: { "(keydown)": "refuseRepeated($event)" }
})
export class FreshKeysDirective {
  protected refuseRepeated(event: KeyboardEvent): void {
    if (event.repeat && Resources.activatingKeys.includes(event.key))
      event.preventDefault();
  }
}
