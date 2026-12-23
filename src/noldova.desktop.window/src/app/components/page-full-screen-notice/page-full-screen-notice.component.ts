/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, DestroyRef, ElementRef, type Signal, type WritableSignal, effect, inject, signal, untracked } from "@angular/core";

import "@noldova/context.core";

import type { FullScreenPage } from "../../models/full-screen-page.js";
import { WebViewService } from "../../services/web-view.service.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-page-full-screen-notice",
  templateUrl: "./page-full-screen-notice.component.html",
  styleUrl: "./page-full-screen-notice.component.css",
  host: { "popover": "manual", "(document:fullscreenchange)": "raise()" }
})
export class PageFullScreenNoticeComponent {
  private readonly element: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly isShownValue: WritableSignal<boolean> = signal(false);
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly resources: typeof Resources = Resources;
  protected readonly page: Signal<FullScreenPage | null> = inject(WebViewService).fullScreenPage;
  protected readonly isShown: Signal<boolean> = this.isShownValue.asReadonly();

  public constructor() {
    this.timer = undefined;
    effect(() => {
      const page = this.page();
      untracked(() => Object.isNull(page) ? this.hide() : this.raise());
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected raise(): void {
    if (Object.isNull(this.page()))
      return;
    this.element.togglePopover(false);
    this.element.togglePopover(true);
    clearTimeout(this.timer);
    this.isShownValue.set(true);
    this.timer = setTimeout(() => this.isShownValue.set(false), Resources.fullScreenNoticeDuration);
  }

  private hide(): void {
    clearTimeout(this.timer);
    this.isShownValue.set(false);
    this.element.togglePopover(false);
  }
}
