/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, DOCUMENT, DestroyRef, type Signal, afterRenderEffect, computed, inject, untracked, viewChild } from "@angular/core";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { ContextMenuTriggerDirective } from "@noldova/ui.components.angular";

import type { MenuSection } from "../../models/menu-section.js";
import type { PageMenu } from "../../models/page-menu.js";
import { MenuService } from "../../services/menu.service.js";
import { OverlayLayerService } from "../../services/overlay-layer.service.js";
import { PageMenuService } from "../../services/page-menu.service.js";
import { WebViewFocusService } from "../../services/web-view-focus.service.js";
import { WindowDocumentsService } from "../../services/window-documents.service.js";
import { PlaceMenuComponent } from "../place-menu/place-menu.component.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-page-menu",
  imports: [ContextMenuTriggerDirective, PlaceMenuComponent],
  templateUrl: "./page-menu.component.html",
  styleUrl: "./page-menu.component.css"
})
export class PageMenuComponent {
  private readonly trigger: Signal<ContextMenuTriggerDirective> = viewChild.required(ContextMenuTriggerDirective);
  private readonly pages: PageMenuService = inject(PageMenuService);
  private readonly menus: MenuService = inject(MenuService);
  private readonly focus: WebViewFocusService = inject(WebViewFocusService);
  private readonly layer: OverlayLayerService = inject(OverlayLayerService);
  private readonly document: Document = inject(DOCUMENT);
  private isRowPressed: boolean = false;

  protected readonly resources: typeof Resources = Resources;
  protected readonly owner: Signal<string | null> = computed(() => this.pages.shown()?.handle.moduleId ?? null);
  protected readonly sections: Signal<readonly MenuSection[]> = computed(() => {
    const shown = this.pages.shown();
    if (Object.isNull(shown))
      return [];
    return this.menus.resolve(Resources.pageMenu, shown.toContext(), shown.handle.moduleId)
      .map(t => t.where(u => u.isNote || u.isSubmenu || u.isEnabled))
      .filter(t => t.entries.length > 0);
  });

  public constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(this.menus.provideGroup(Resources.pageSpellingGroup, t => this.pages.suggestionsFor(t)));
    destroyRef.onDestroy(inject(WindowDocumentsService).follow((document, signal) =>
      document.defaultView?.addEventListener(Resources.windowBlurEvent, () => this.closeWithoutFocus(document), { signal })));
    afterRenderEffect(() => {
      const shown = this.pages.shown();
      untracked(() => this.follow(shown));
    });
  }

  protected readonly pressedArguments = (): JsonObject => {
    const shown = this.pages.shown();
    return Object.isNull(shown) ? {} : { [Resources.menuNumberArgument]: shown.menu.number };
  };

  protected readonly runPressed = (run: () => void): void => {
    const shown = this.pages.shown();
    this.isRowPressed = true;
    queueMicrotask(() => this.focus.runSettled(() => {
      run();
      this.leave(shown);
    }));
  };

  private closeWithoutFocus(left: Document): void {
    const isLayer = left !== this.document;
    if (isLayer === this.layer.hasKeyboard && !left.hasFocus())
      this.trigger().close();
  }

  private follow(shown: PageMenu | null): void {
    const trigger = this.trigger();
    trigger.close();
    if (Object.isNull(shown) || this.sections().length === 0)
      return;
    const { x, y, isKeyboard } = shown.menu;
    if (isKeyboard)
      trigger.open(new DOMRect(x, y, 0, 0), Resources.keyboardFocusOrigin, shown.handle.guest);
    else
      trigger.openAtPointer(new MouseEvent(Resources.contextMenuEvent, { clientX: x, clientY: y, button: Resources.secondaryButton }), shown.handle.guest);
    this.pages.noteOpen(shown.handle);
    this.isRowPressed = false;
    let isPagePressed = false;
    const release = shown.handle.watchDismissal(() => {
      isPagePressed = true;
      trigger.close();
    });
    const closing = trigger.closed.subscribe(() => {
      closing.unsubscribe();
      this.pages.noteOpen(null);
      release();
      if (!isPagePressed && !this.isRowPressed)
        this.leave(shown);
    });
  }

  private leave(shown: PageMenu | null): void {
    if (shown?.menu.isEditable === true)
      queueMicrotask(() => void this.pages.leaveAsync(shown));
  }
}
