/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FullScreenFixture {
  private readonly page: HTMLDialogElement = document.body.appendChild(document.createElement("dialog"));
  private readonly element = vi.spyOn(document, "fullscreenElement", "get").mockReturnValue(this.page);

  public constructor() {
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    vi.spyOn(document, "exitFullscreen").mockImplementation(() => new Promise<void>(() => undefined));
    this.page.showModal();
  }

  public static get focused(): Element | null {
    return document.querySelector(":focus");
  }

  public end(): void {
    this.page.remove();
    this.element.mockReturnValue(null);
  }

  public static report(): void {
    document.dispatchEvent(new Event("fullscreenchange"));
  }
}
