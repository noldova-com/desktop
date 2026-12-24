/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Mock } from "vitest";

export class FullScreenFixture {
  private readonly page: HTMLDialogElement = document.body.appendChild(document.createElement("dialog"));
  private readonly element: Mock<() => Element | null> = vi.spyOn(document, "fullscreenElement", "get").mockReturnValue(this.page);
  private readonly hidden: Mock<() => boolean> = vi.spyOn(document, "hidden", "get").mockReturnValue(false);

  public readonly exits: Mock<() => Promise<void>> = vi.spyOn(document, "exitFullscreen").mockImplementation(() => new Promise<void>(() => undefined));

  public constructor() {
    this.page.showModal();
  }

  public static get focused(): Element | null {
    return document.querySelector(":focus");
  }

  public async endAsync(): Promise<void> {
    this.clear();
    await FullScreenFixture.reportAsync();
  }

  public async hideAsync(): Promise<void> {
    this.setHidden(true);
    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
  }

  public setHidden(isHidden: boolean): void {
    this.hidden.mockReturnValue(isHidden);
  }

  public enter(): void {
    document.body.append(this.page);
    this.element.mockReturnValue(this.page);
  }

  public clear(): void {
    this.page.remove();
    this.element.mockReturnValue(null);
  }

  public static async reportAsync(): Promise<void> {
    document.dispatchEvent(new Event("fullscreenchange"));
    await Promise.resolve();
  }
}
