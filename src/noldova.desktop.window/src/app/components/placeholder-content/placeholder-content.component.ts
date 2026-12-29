/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { NgComponentOutlet } from "@angular/common";
import { Component, ElementRef, ErrorHandler, Injector, type InputSignal, type ResourceRef, type Signal, type Type, computed, inject, input, resource, signal } from "@angular/core";

import "@noldova/context.core";

import { ContentPadding } from "../../enums/content-padding.js";
import { PageNotLoadedException } from "../../exceptions/page-not-loaded.exception.js";
import type { ContributionMatch } from "../../models/contribution-match.js";
import { ContentPaddingRef } from "../../models/content-padding-ref.js";
import { TabContent } from "../../models/tab-content.js";
import { WindowPartTokens } from "../../models/window-part-tokens.js";
import { EmptyWindowComponent } from "../empty-window/empty-window.component.js";

@Component({
  selector: "nol-placeholder-content",
  imports: [EmptyWindowComponent, NgComponentOutlet],
  templateUrl: "./placeholder-content.component.html",
  styleUrl: "./placeholder-content.component.css",
  host: {
    "[class.nol-placeholder-content-padded]": "isPadded()",
    "[attr.data-press-owner]": "match().context?.moduleId"
  }
})
export class PlaceholderContentComponent {
  private readonly injector: Injector = inject(Injector);
  private readonly errors: ErrorHandler = inject(ErrorHandler);

  protected readonly content: ResourceRef<TabContent | undefined> = resource({
    params: () => ({ match: this.match() }),
    loader: ({ params }) => this.loadAsync(params.match)
  });
  protected readonly isPadded: Signal<boolean> = computed(() => {
    if (!this.content.hasValue())
      return false;
    const value = this.content.value();
    return (value.pagePadding.value() ?? value.padding) === ContentPadding.Default;
  });

  public readonly element: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  public readonly match: InputSignal<ContributionMatch> = input.required<ContributionMatch>();
  public readonly isLoaded: Signal<boolean> = computed(() => this.content.hasValue());

  private async loadAsync(match: ContributionMatch): Promise<TabContent> {
    const component = await this.loadComponentAsync(match);
    const pagePadding = new ContentPaddingRef();
    const injector = Injector.create({
      providers: [
        { provide: WindowPartTokens.context, useValue: match.context },
        { provide: WindowPartTokens.contentPadding, useValue: pagePadding },
        { provide: WindowPartTokens.shown, useValue: signal(true).asReadonly() },
        { provide: WindowPartTokens.activeDocument, useValue: signal(false).asReadonly() }
      ],
      parent: this.injector
    });
    return new TabContent(component, injector, {}, match.padding, pagePadding);
  }

  private async loadComponentAsync(match: ContributionMatch): Promise<Type<unknown>> {
    try {
      return await match.loadComponent();
    }
    catch (error) {
      this.errors.handleError(Object.isNull(match.context) ? error : new PageNotLoadedException(match.context.moduleId, error));
      throw error;
    }
  }
}
