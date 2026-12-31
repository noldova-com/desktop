/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, DestroyRef, ElementRef, Injector, type Signal, afterNextRender, afterRenderEffect, computed, inject, input, viewChild } from "@angular/core";

import "@noldova/context.core";
import { OverlayAlignment, OverlaySide, PopoverDirective, PopoverTriggerDirective, TextFieldComponent, TooltipDirective } from "@noldova/ui.components.angular";

import { Resources } from "../../../resources.js";
import { TabSetColor } from "../../enums/tab-set-color.js";
import type { CommandRow } from "../../models/command-row.js";
import type { TabSet } from "../../models/layout/tab-set.js";
import { TabRowService } from "../../services/tab-row.service.js";
import { TabSetMenuService } from "../../services/tab-set-menu.service.js";
import { TabSetService } from "../../services/tab-set.service.js";

@Component({
  selector: "nol-tab-set-head",
  imports: [PopoverDirective, PopoverTriggerDirective, TextFieldComponent, TooltipDirective],
  templateUrl: "./tab-set-head.component.html",
  styleUrl: "./tab-set-head.component.css"
})
export class TabSetHeadComponent {
  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector: Injector = inject(Injector);
  private readonly tabRows: TabRowService = inject(TabRowService);
  private readonly trigger: Signal<PopoverTriggerDirective> = viewChild.required(PopoverTriggerDirective);
  private readonly nameField: Signal<ElementRef<HTMLInputElement> | undefined> = viewChild("name", { read: ElementRef });
  private frame: number = 0;

  protected readonly resources: typeof Resources = Resources;
  protected readonly start: OverlayAlignment = OverlayAlignment.Start;
  protected readonly colors: readonly TabSetColor[] = Object.values(TabSetColor);
  protected readonly sets: TabSetService = inject(TabSetService);
  protected readonly menus: TabSetMenuService = inject(TabSetMenuService);
  protected readonly rows: Signal<readonly CommandRow[]> = computed(() => this.menus.rowsOf(this.set()));
  protected readonly side: Signal<OverlaySide> = computed(() => this.tooltipSide());

  public readonly set = input.required<TabSet>();
  public readonly isIconsOnly = input<boolean>(false);
  public readonly tooltipSide = input<OverlaySide>(OverlaySide.below);

  public constructor() {
    afterNextRender(() => {
      if (this.isAsked())
        this.askOnceStill([]);
    });
    afterRenderEffect(() => {
      const isOpen = this.trigger().isOpen();
      this.host.style.minInlineSize = isOpen ? Resources.formatPixels(this.host.getBoundingClientRect().width) : String.empty;
      this.sets.noteCard(this.set().id, isOpen);
    });
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(this.frame);
      this.sets.noteCard(this.set().id, false);
    });
  }

  protected toggle(event: Event): void {
    event.stopPropagation();
    this.sets.toggle(this.set());
  }

  protected showCard(event: Event, card: PopoverTriggerDirective): void {
    event.preventDefault();
    event.stopPropagation();
    card.toggle();
  }

  protected focusName(): void {
    afterNextRender(() => {
      const field: HTMLInputElement | undefined = this.nameField()?.nativeElement;
      field?.focus();
      field?.select();
    }, { injector: this.injector });
  }

  protected run(row: CommandRow, card: PopoverTriggerDirective): void {
    if (!row.isEnabled)
      return;
    card.close();
    this.tabRows.run(row);
  }

  protected rename(event: Event): void {
    for (const field of [event.target].filter(t => t instanceof HTMLInputElement))
      this.sets.rename(this.set(), field.value);
  }

  protected stepColor(event: KeyboardEvent): void {
    const step = Resources.colorSteps.get(event.key);
    if (Object.isUndefined(step) || !(event.currentTarget instanceof HTMLElement))
      return;
    event.preventDefault();
    const index = (this.colors.indexOf(this.set().color) + step + this.colors.length) % this.colors.length;
    for (const color of this.colors.slice(index, index + 1))
      this.sets.recolor(this.set(), color);
    event.currentTarget.querySelectorAll<HTMLElement>(Resources.tabSetColorSelector)[index]?.focus();
  }

  private askOnceStill(places: readonly number[]): void {
    this.frame = requestAnimationFrame(() => {
      const place = this.host.getBoundingClientRect().left;
      const recent = [...places, place].slice(-Resources.stillTabSetHeadFrames);
      if (recent.length < Resources.stillTabSetHeadFrames || recent.some(t => t !== place)) {
        this.askOnceStill(recent);
        return;
      }
      if (!this.isAsked())
        return;
      this.sets.ask(null);
      this.trigger().toggle();
    });
  }

  private isAsked(): boolean {
    return this.sets.named() === this.set().id;
  }
}
