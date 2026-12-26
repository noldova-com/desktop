/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../../resources.js";

export class LayerDocument {
  private readonly page: Document;
  private readonly layer: Document;
  private readonly watch: MutationObserver;
  private readonly copies: Map<Element, Element> = new Map<Element, Element>();
  private readonly fontsLoaded: () => void = () => void this.loadFontsAsync();
  private hasLoaded: boolean = false;

  public readonly root: HTMLElement;

  public constructor(page: Document, layer: Document) {
    this.page = page;
    this.layer = layer;
    this.root = layer.createElement(Resources.layerRootElement);
    this.root.style.position = Resources.fixedPosition;
    layer.body.append(this.root);
    this.watch = new MutationObserver(() => this.copy());
    this.watch.observe(page.head, { childList: true, subtree: true, characterData: true, attributes: true });
    this.watch.observe(page.documentElement, { attributes: true });
    this.watch.observe(page.body, { attributes: true });
    page.fonts.addEventListener(Resources.fontsLoadedEvent, this.fontsLoaded);
    this.copy();
  }

  public get isReady(): boolean {
    return this.hasLoaded;
  }

  public async loadAsync(): Promise<void> {
    const sheets = [...this.copies.values()].filter(t => t.matches(Resources.linkedSheetSelector));
    await Promise.all(sheets.map(t => LayerDocument.whenLoadedAsync(t)));
    await this.loadFontsAsync();
    this.hasLoaded = true;
  }

  public update(): void {
    if (this.watch.takeRecords().length > 0)
      this.copy();
  }

  public place(left: number, top: number, width: number, height: number): void {
    const style = this.root.style;
    style.left = Resources.formatPixels(-left);
    style.top = Resources.formatPixels(-top);
    style.width = Resources.formatPixels(width);
    style.height = Resources.formatPixels(height);
  }

  public close(): void {
    this.watch.disconnect();
    this.page.fonts.removeEventListener(Resources.fontsLoadedEvent, this.fontsLoaded);
  }

  private copy(): void {
    LayerDocument.copyAttributes(this.page.documentElement, this.layer.documentElement);
    LayerDocument.copyAttributes(this.page.body, this.layer.body);
    for (const element of [this.layer.documentElement, this.layer.body])
      for (const [name, value] of Resources.layerPageStyles)
        element.style.setProperty(name, value, Resources.importantPriority);
    this.copySheets();
  }

  private copySheets(): void {
    const sheets = new Set(this.page.head.querySelectorAll(Resources.sheetSelector));
    for (const [sheet, copy] of this.copies) {
      if (sheets.has(sheet))
        continue;
      copy.remove();
      this.copies.delete(sheet);
    }
    let previous: Element | null = null;
    for (const sheet of sheets) {
      const copy = this.copies.get(sheet) ?? this.addCopy(sheet);
      LayerDocument.copyAttributes(sheet, copy);
      if (copy.textContent !== sheet.textContent)
        copy.textContent = sheet.textContent;
      if (Object.isNull(previous)) {
        if (this.layer.head.firstElementChild !== copy)
          this.layer.head.prepend(copy);
      }
      else if (previous.nextElementSibling !== copy)
        previous.after(copy);
      previous = copy;
    }
  }

  private addCopy(sheet: Element): Element {
    const copy = this.layer.importNode(sheet, true);
    this.copies.set(sheet, copy);
    return copy;
  }

  private async loadFontsAsync(): Promise<void> {
    this.root.getBoundingClientRect();
    const used = new Set([...this.page.fonts].filter(t => t.status === Resources.loadedFontStatus).map(t => LayerDocument.describe(t)));
    const missing = [...this.layer.fonts].filter(t => t.status === Resources.unloadedFontStatus && used.has(LayerDocument.describe(t)));
    await Promise.allSettled(missing.map(t => t.load()));
  }

  private static describe(face: FontFace): string {
    return [face.family, face.weight, face.style, face.stretch, face.unicodeRange].join(Resources.fontFieldSeparator);
  }

  private static whenLoadedAsync(sheet: Element): Promise<void> {
    return new Promise(resolve => {
      for (const type of Resources.sheetLoadEvents)
        sheet.addEventListener(type, () => resolve(), { once: true });
    });
  }

  private static copyAttributes(source: Element, target: Element): void {
    for (const name of target.getAttributeNames())
      if (!source.hasAttribute(name))
        target.removeAttribute(name);
    for (const { name, value } of source.attributes) {
      const copied = source instanceof HTMLLinkElement && name === Resources.hrefAttribute ? source.href : value;
      if (target.getAttribute(name) !== copied)
        target.setAttribute(name, copied);
    }
  }
}
