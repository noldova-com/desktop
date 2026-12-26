/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class MovedPageFixture extends HTMLElement {
  private static readonly NAME: string = "nol-test-moved-page";

  public readonly calls: string[] = [];

  public connectedCallback(): void {
    this.calls.push("in");
  }

  public disconnectedCallback(): void {
    this.calls.push("out");
  }

  public connectedMoveCallback(): void {
    this.calls.push("moved");
  }

  public static addTo(parent: HTMLElement): MovedPageFixture {
    if (customElements.get(MovedPageFixture.NAME) === undefined)
      customElements.define(MovedPageFixture.NAME, MovedPageFixture);
    MovedPageFixture.define(MovedPageFixture);
    const page = new MovedPageFixture();
    parent.append(document.createElement("webview"), page);
    return page;
  }

  public static define(type: CustomElementConstructor | undefined): void {
    const find = customElements.get.bind(customElements);
    vi.spyOn(customElements, "get").mockImplementation(name => name === "webview" ? type : find(name));
  }
}
