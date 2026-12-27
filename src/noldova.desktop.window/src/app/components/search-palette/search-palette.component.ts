/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ChangeDetectorRef, Component, DestroyRef, ElementRef, ErrorHandler, type Signal, type WritableSignal, computed, inject, signal } from "@angular/core";

import "@noldova/context.core";
import { QuickInputComponent, QuickInputItem } from "@noldova/ui.components.angular";

import { KnownIcon } from "../../models/known-icon.js";
import type { SearchFilter } from "../../models/search-filter.js";
import type { SearchRow } from "../../models/search-row.js";
import type { SearchSession } from "../../models/search-session.js";
import type { TextRange } from "../../models/text-range.js";
import { SearchPaletteService } from "../../services/search-palette.service.js";
import { SearchService } from "../../services/search.service.js";
import { WebViewFocusService } from "../../services/web-view-focus.service.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-search-palette",
  imports: [QuickInputComponent],
  templateUrl: "./search-palette.component.html",
  styleUrl: "./search-palette.component.css"
})
export class SearchPaletteComponent {
  private readonly palette: SearchPaletteService = inject(SearchPaletteService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly focus: WebViewFocusService = inject(WebViewFocusService);
  private readonly session: SearchSession = inject(SearchService).createSession();
  private readonly rows: Signal<ReadonlyMap<string, SearchRow>> = computed(() => new Map(this.session.groups().flatMap(t => t.rows).map(t => [t.id, t])));
  private pressedUnder: number;

  protected readonly resources: typeof Resources = Resources;
  protected readonly label: Signal<string> = inject(SearchService).placeholder;
  protected readonly query: WritableSignal<string> = signal(this.palette.request.query);
  protected readonly isTooLong: Signal<boolean> = computed(() => {
    const limit = Resources.searchCharacterLimit;
    const maximumUtf16Units = 2 * limit;
    const text = this.query();
    return text.length > maximumUtf16Units || Array.from(text).length > limit;
  });
  protected readonly filters: Signal<readonly SearchFilter[]> = this.session.filters;
  protected readonly isSearching: Signal<boolean> = this.session.isSearching;
  protected readonly itemsQuery: Signal<string> = computed(() => this.isTooLong() ? this.query() : this.session.answeredText());
  protected readonly emptyText: Signal<string> = computed(() =>
    this.isTooLong() ? Resources.searchTooLong : this.session.query().isEmpty ? String.empty : Resources.nothingFound);
  protected readonly items: Signal<readonly QuickInputItem[]> = computed(() => this.isTooLong() ? [] : this.session.groups().flatMap(group => group.rows.map((t, index) =>
    new QuickInputItem(t.id, t.result.title, KnownIcon.of(t.source.icon), t.result.detail, t.result.keyLabel, SearchPaletteComponent.indicesOf(t.result.titleMatch),
      SearchPaletteComponent.indicesOf(t.result.detailMatch), index === 0 ? group.heading : null))));

  public constructor() {
    this.session.choose(this.palette.request.source);
    this.search(this.query());
    this.pressedUnder = this.session.filterChanges;
    const changes = inject(ChangeDetectorRef);
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    host.addEventListener(Resources.keyDownEvent, event => this.noteKey(event), { capture: true });
    host.addEventListener(Resources.keyDownEvent, () => changes.detectChanges(), { capture: true });
    host.addEventListener(Resources.clickEvent, event => this.noteClick(event), { capture: true });
    inject(DestroyRef).onDestroy(() => this.session.close());
  }

  protected search(text: string): void {
    this.query.set(text);
    this.session.search(this.isTooLong() ? String.empty : text);
  }

  protected choose(filter: SearchFilter): void {
    this.session.choose(filter.source);
  }

  protected moveFilter(event: KeyboardEvent): void {
    event.preventDefault();
    this.session.moveFilter(event.shiftKey ? -1 : 1);
  }

  protected open(item: QuickInputItem): void {
    if (this.pressedUnder !== this.session.filterChanges)
      return;
    const row = this.rows().get(item.id);
    this.palette.close();
    if (!Object.isUndefined(row))
      this.focus.runSettled(() => void row.result.openAsync().catch((error: unknown) => this.errors.handleError(error)));
  }

  protected close(): void {
    this.palette.close();
  }

  private noteKey(event: KeyboardEvent): void {
    if (event.key === Resources.enterKey && !event.isComposing && event.keyCode !== Resources.compositionKeyCode)
      this.pressedUnder = this.session.filterChanges;
  }

  private noteClick(event: MouseEvent): void {
    if (event.target instanceof Element && !Object.isNull(event.target.closest(Resources.searchRowSelector)))
      this.pressedUnder = this.session.filterChanges;
  }

  private static indicesOf(range: TextRange | null): readonly number[] {
    return Object.isNull(range) ? [] : Array.from({ length: range.length }, (_, t) => range.start + t);
  }
}
