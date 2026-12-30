/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ChangeDetectorRef, Component, DestroyRef, type Signal, type WritableSignal, computed, inject, signal, viewChild } from "@angular/core";

import "@noldova/context.core";
import { ContextMenuTriggerDirective } from "@noldova/ui.components.angular";
import type { JsonObject } from "@noldova/context.json";

import { EditTarget } from "../../models/edit-target.js";
import type { MenuSection } from "../../models/menu-section.js";
import { PageSelection } from "../../models/page-selection.js";
import { SelectionMenuRequest } from "../../models/selection-menu-request.js";
import { EditTargetService } from "../../services/edit-target.service.js";
import { MenuService } from "../../services/menu.service.js";
import { WindowDocumentsService } from "../../services/window-documents.service.js";
import { PlaceMenuComponent } from "../place-menu/place-menu.component.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-selection-menu",
  imports: [ContextMenuTriggerDirective, PlaceMenuComponent],
  templateUrl: "./selection-menu.component.html",
  styleUrl: "./selection-menu.component.css"
})
export class SelectionMenuComponent {
  private readonly trigger: Signal<ContextMenuTriggerDirective> = viewChild.required(ContextMenuTriggerDirective);
  private readonly menus: MenuService = inject(MenuService);
  private readonly edits: EditTargetService = inject(EditTargetService);
  private readonly changes: ChangeDetectorRef = inject(ChangeDetectorRef);
  private readonly request: WritableSignal<SelectionMenuRequest | null> = signal(null);

  protected readonly resources: typeof Resources = Resources;
  protected readonly sections: Signal<readonly MenuSection[]> = computed(() => {
    const request = this.request();
    if (Object.isNull(request))
      return [];
    const url: JsonObject = Object.isNull(request.url) ? {} : { [Resources.urlArgument]: request.url };
    return [...this.menus.resolve(Resources.selectionMenu, { [Resources.lengthArgument]: request.length, ...url }),
      ...Object.isNull(request.url) ? [] : this.menus.resolve(Resources.linkMenu, url)];
  });

  public constructor() {
    inject(DestroyRef).onDestroy(inject(WindowDocumentsService).follow((document, signal) => {
      document.addEventListener(Resources.contextMenuEvent, event => this.openAtPointer(event, document), { capture: true, signal });
      document.addEventListener(Resources.keyDownEvent, event => this.openFromKeyboard(event, document), { capture: true, signal });
    }));
  }

  protected readonly pressedArguments = (shown: JsonObject): JsonObject => {
    const selection = Resources.lengthArgument in shown ? this.edits.pageSelection : null;
    return Object.isNull(selection) ? {} : { [Resources.textArgument]: selection.readText(), [Resources.markdownArgument]: selection.readMarkdown() };
  };

  private openAtPointer(event: MouseEvent, document: Document): void {
    const target = PageSelection.elementOf(event.target);
    const selection = PageSelection.in(document);
    if (event.button !== Resources.secondaryButton && !event.ctrlKey || Object.isNull(target) || this.hasOwnMenu(target) || Object.isNull(selection)
      || !selection.isAt(target, event.clientX, event.clientY) || !this.prepare(selection, target, document))
      return;
    this.trigger().openAtPointer(event, selection.element);
  }

  private openFromKeyboard(event: KeyboardEvent, document: Document): void {
    if (event.key !== Resources.contextMenuKey && !(event.key === Resources.functionKey && event.shiftKey))
      return;
    const target = PageSelection.elementOf(event.target);
    const selection = PageSelection.in(document);
    if (Object.isNull(target) || this.hasOwnMenu(target) || Object.isNull(selection) || !target.contains(selection.element) || !this.prepare(selection, null, document))
      return;
    event.preventDefault();
    event.stopPropagation();
    const line = selection.lastShownLine();
    this.trigger().open(new DOMRect(line.left, line.bottom, 0, 0), Resources.keyboardFocusOrigin, target === document.body ? selection.element : target);
  }

  private hasOwnMenu(target: HTMLElement): boolean {
    return !Object.isNull(EditTarget.fieldOf(target)) || !Object.isNull(this.edits.sourceOf(target)) || !Object.isNull(target.closest(Resources.menuSelector));
  }

  private prepare(selection: PageSelection, target: HTMLElement | null, document: Document): boolean {
    const { length } = selection.readText().trim();
    const link = target?.closest(Resources.linkSelector) ?? null;
    this.edits.followPageSelection(document);
    this.request.set(length === 0 ? null : new SelectionMenuRequest(length, link?.getAttribute(Resources.hrefAttribute) ?? null));
    this.changes.detectChanges();
    return this.sections().length > 0;
  }
}
