/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ButtonLook } from "./button-look";

export class ButtonLookFixture {
  public static readonly clear: string = "rgba(0, 0, 0, 0)";

  public static resolveColor(token: string): string {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.backgroundColor = `var(${token})`;
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color;
  }

  public static lookOf(button: HTMLButtonElement): ButtonLook {
    return new ButtonLook(button.getAttribute("aria-pressed"), getComputedStyle(button, "::before").backgroundColor);
  }
}
