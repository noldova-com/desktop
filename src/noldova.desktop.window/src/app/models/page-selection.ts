/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { MarkdownSelection } from "@noldova/ui.components.angular";

import { Resources } from "../../resources.js";
import { DomType } from "./dom-type.js";

export class PageSelection {
  private readonly selection: Selection;
  private readonly range: Range;
  private readonly container: HTMLElement;
  private answer: DataTransfer | null = null;
  private isAsked: boolean = false;

  private constructor(selection: Selection, range: Range, container: HTMLElement) {
    this.selection = selection;
    this.range = range;
    this.container = container;
  }

  public get element(): HTMLElement {
    for (let around: HTMLElement | null = this.container; !Object.isNull(around); around = around.parentElement)
      if (around.getClientRects().length > 0)
        return around;
    return this.container;
  }

  public static in(document: Document): PageSelection | null {
    const selection = document.getSelection();
    if (Object.isNull(selection) || selection.rangeCount === 0 || selection.isCollapsed)
      return null;
    const range = selection.getRangeAt(0);
    const container = PageSelection.elementOf(range.commonAncestorContainer) ?? document.body;
    return container.isContentEditable ? null : new PageSelection(selection, range, container);
  }

  public static elementOf(target: EventTarget | null): HTMLElement | null {
    let node = DomType.is(target, Node) ? target : null;
    while (!Object.isNull(node) && !DomType.is(node, HTMLElement))
      node = node.parentNode;
    return node;
  }

  public readText(): string {
    const answer = this.ask();
    return Object.isNull(answer) ? this.selection.toString() : answer.getData(Resources.plainTextType);
  }

  public readMarkdown(): string {
    const answer = this.ask();
    if (Object.isNull(answer))
      return MarkdownSelection.textOf(this.range);
    const markdown = answer.getData(Resources.markdownType);
    return markdown.length > 0 ? markdown : answer.getData(Resources.plainTextType);
  }

  public isAt(target: Node, x: number, y: number): boolean {
    const place = target.ownerDocument?.caretPositionFromPoint(x, y);
    if (Object.isNullOrUndefined(place) || !DomType.is(place.offsetNode, Text) || !target.contains(place.offsetNode) || !this.range.intersectsNode(place.offsetNode))
      return false;
    return this.linesOf(place.offsetNode).some(t => {
      const slack = t.height / Resources.selectionLineSlack;
      return x >= t.left && x <= t.right && y >= t.top - slack && y <= t.bottom + slack;
    });
  }

  public lastShownLine(): DOMRect {
    const view = this.element.ownerDocument.documentElement;
    const lines = [...this.range.getClientRects()].filter(t => t.width > 0);
    return lines.findLast(t => t.top >= 0 && t.bottom <= view.clientHeight) ?? lines.at(-1) ?? this.element.getBoundingClientRect();
  }

  private ask(): DataTransfer | null {
    if (this.isAsked)
      return this.answer;
    this.isAsked = true;
    const clipboardData = new DataTransfer();
    const event = new ClipboardEvent(Resources.copyEvent, { clipboardData, bubbles: true, cancelable: true, composed: true });
    const start = PageSelection.elementOf(this.range.startContainer) ?? this.container;
    this.answer = start.dispatchEvent(event) ? null : clipboardData;
    return this.answer;
  }

  private linesOf(node: Text): readonly DOMRect[] {
    const chosen = node.ownerDocument.createRange();
    chosen.setStart(node, node === this.range.startContainer ? this.range.startOffset : 0);
    chosen.setEnd(node, node === this.range.endContainer ? this.range.endOffset : node.length);
    return [...chosen.getClientRects()];
  }
}
