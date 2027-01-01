/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, ElementRef, type Signal, computed, effect, input, linkedSignal, output, untracked, viewChild } from "@angular/core";

import "@noldova/context.core";
import { ButtonComponent, ButtonVariant, CheckboxComponent, ChoicePillsComponent, FieldMessageComponent, SelectComponent, SelectOption, SliderComponent, TextFieldComponent, TooltipDirective }
  from "@noldova/ui.components.angular";
import type { JsonValue } from "@noldova/context.json";
import { type SettingDefinition, SettingKind, type SettingOption } from "@noldova/desktop.protocol";

import { Resources } from "../../../resources.js";
import { DescribedCheckboxDirective } from "../../directives/described-checkbox.directive.js";
import type { SettingNoteAction } from "../../models/setting-note-action.js";
import { TextEntry } from "../../models/text-entry.js";
import { HighlightedTextComponent } from "../highlighted-text/highlighted-text.component.js";
import { SettingListComponent } from "../setting-list/setting-list.component.js";

@Component({
  selector: "nol-setting-row",
  imports: [ButtonComponent, CheckboxComponent, ChoicePillsComponent, DescribedCheckboxDirective, FieldMessageComponent, HighlightedTextComponent,
    SelectComponent, SettingListComponent, SliderComponent, TextFieldComponent, TooltipDirective],
  templateUrl: "./setting-row.component.html",
  styleUrl: "./setting-row.component.css",
  host: {
    "class": "nol-setting-row",
    "[attr.data-setting]": "definition().name.text",
    "[class.nol-setting-row-static]": "!hasControl()"
  }
})
export class SettingRowComponent {
  private static count: number = 0;

  private readonly field: Signal<ElementRef<HTMLInputElement> | undefined> = viewChild("field", { read: ElementRef<HTMLInputElement> });
  private readonly index: number = SettingRowComponent.count++;

  private isEdited: boolean = false;
  private enteredText: string | undefined;

  protected readonly resources: typeof Resources = Resources;
  protected readonly errorId: string = `${Resources.settingErrorIdPrefix}${this.index}`;
  protected readonly descriptionId: string = `${Resources.settingDescriptionIdPrefix}${this.index}`;
  protected readonly noteId: string = `${Resources.settingNoteIdPrefix}${this.index}`;
  protected readonly kinds: typeof SettingKind = SettingKind;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly current: Signal<JsonValue> = computed(() => {
    const newest = this.newest();
    const value = Object.isUndefined(newest) ? this.value() : newest();
    const type = this.definition().type;
    return Object.isUndefined(value) || (Object.isNull(value) && !type.isUnlimited) || type.hides(value) ? this.definition().defaultValue : value;
  });
  protected readonly isUnlimited: Signal<boolean> = computed(() => this.definition().type.isUnlimited && Object.isNull(this.current()));
  protected readonly kept: Signal<number | null> = linkedSignal<JsonValue, number | null>({
    source: this.current,
    computation: (value, previous) => Object.isNumber(value) ? value : previous?.value ?? null
  });
  protected readonly shownNumber: Signal<number | null> = computed(() => {
    const kept = this.kept();
    return this.isUnlimited() ? null : kept;
  });
  protected readonly refusal: Signal<string | null> = computed(() => {
    const check = this.check();
    const value = this.current();
    return Object.isNull(check) || this.definition().type.kind === SettingKind.List ? null : untracked(() => check(this.asString(value)));
  });
  protected readonly message: Signal<string | null> = computed(() => {
    const draft = this.draft();
    return Object.isUndefined(draft) ? this.refusal() : draft.message;
  });
  protected readonly describedBy: Signal<string> = computed(() =>
    [this.descriptionId, ...Object.isNull(this.note()) ? [] : [this.noteId], ...Object.isNull(this.message()) ? [] : [this.errorId]].join(Resources.idListSeparator));
  protected readonly isWaiting: Signal<boolean> = computed(() => this.definition().type.isDynamic && Object.isNull(this.supplied()));
  protected readonly options: Signal<readonly SelectOption[]> = computed(() => {
    const type = this.definition().type;
    const supplied = this.supplied();
    if (!type.isDynamic)
      return type.options.filter(t => !t.isHidden).map(t => new SelectOption(t.value, t.title));
    const current = this.asString(this.current());
    if (Object.isNull(supplied))
      return [new SelectOption(current, current.length === 0 ? Resources.emptyOptionValue : current)];
    const options = supplied.map(t => new SelectOption(t.value, t.title));
    return options.some(t => t.value === current) ? options : [new SelectOption(current, Resources.formatUnavailableOption(current)), ...options];
  });
  protected readonly hasControl: Signal<boolean> = computed(() => {
    const kind = this.definition().type.kind;
    const listed = kind === SettingKind.Modules ? this.modules() : kind === SettingKind.Languages ? this.languages() : null;
    return this.isSet() || (kind !== SettingKind.KeyBindings && (Object.isNull(listed) || listed.length > 0));
  });
  protected readonly isFew: Signal<boolean> = computed(() => this.options().length >= Resources.choicePillMinimum && this.options().length <= Resources.choicePillLimit);
  protected readonly items: Signal<readonly string[]> = computed(() => {
    const value = this.current();
    return Array.isArray(value) ? value.filter((t): t is string => Object.isString(t)) : [];
  }, { equal: (one, other) => one.length === other.length && one.every((t, index) => t === other[index]) });
  protected readonly chosen: Signal<ReadonlySet<string>> = computed(() => new Set(this.items()));

  public readonly definition = input.required<SettingDefinition>();
  public readonly value = input<JsonValue | undefined>(undefined);
  public readonly draft = input<TextEntry | undefined>(undefined);
  public readonly newest = input<Signal<JsonValue | undefined> | undefined>(undefined);
  public readonly isPending = input<boolean>(false);
  public readonly isSet = input<boolean>(false);
  public readonly query = input<string>(String.empty);
  public readonly modules = input<readonly SelectOption[]>([]);
  public readonly languages = input<readonly SelectOption[]>([]);
  public readonly note = input<string | null>(null);
  public readonly noteAction = input<SettingNoteAction | null>(null);
  public readonly canRunNote = input<boolean>(false);
  public readonly isRequired = input<boolean>(false);
  public readonly isInverse = input<boolean>(false);
  public readonly canRun = input<boolean>(false);
  public readonly supplied = input<readonly SettingOption[] | null>(null);
  public readonly check = input<((value: string) => string | null) | null>(null);
  public readonly changed = output<JsonValue>();
  public readonly drafted = output<TextEntry | undefined>();
  public readonly reset = output<void>();
  public readonly run = output<void>();
  public readonly noteRun = output<SettingNoteAction>();

  public constructor() {
    effect(() => {
      const field = this.field()?.nativeElement;
      if (Object.isUndefined(field))
        return;
      const stored = field.type === "number" ? String(this.shownNumber() ?? String.empty) : this.asString(this.current());
      const text = this.draft()?.text ?? stored;
      if (field.value !== text || (this.isUnlimited() && field.validity.badInput))
        field.value = text;
    });
  }

  protected choose(value: JsonValue): void {
    this.changed.emit(value);
  }

  protected chooseUnlimited(isChecked: boolean): void {
    this.drafted.emit(undefined);
    if (isChecked) {
      this.choose(null);
      return;
    }
    this.choose(this.kept() ?? this.asNumber(this.definition().defaultValue));
  }

  protected commit(event: Event): void {
    const field = event.target;
    if (!(field instanceof HTMLInputElement))
      return;
    if (event instanceof KeyboardEvent) {
      if (event.isComposing || (!this.isEdited && !Object.isString(this.draft()?.message)))
        return;
      this.enteredText = field.value;
    } else if (event.type === Resources.changeEvent ? this.enteredText === field.value : !this.isEdited)
      return;
    this.isEdited = false;
    if (!field.validity.badInput && field.value === this.asString(this.current())) {
      if (!this.isPending())
        this.drafted.emit(undefined);
      return;
    }
    if (field.type === "number")
      this.commitNumber(field);
    else
      this.commitText(field);
  }

  protected draftText(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.isEdited = true;
      this.enteredText = undefined;
      this.drafted.emit(new TextEntry(event.target.value, null));
    }
  }

  protected revert(event: Event): void {
    if (!(event.target instanceof HTMLInputElement))
      return;
    const stored = this.asString(this.current());
    if (Object.isUndefined(this.draft()) && event.target.value === stored)
      return;
    event.stopPropagation();
    this.isEdited = false;
    this.enteredText = undefined;
    event.target.value = stored;
    this.drafted.emit(undefined);
  }

  protected toggleModule(id: string, isChecked: boolean): void {
    const isChosen = isChecked !== this.isInverse();
    const chosen = new Set(this.chosen());
    if (isChosen)
      chosen.add(id);
    else
      chosen.delete(id);
    this.choose(this.modules().map(t => t.value).filter(t => chosen.has(t)));
  }

  protected toggleLanguage(tag: string, isChecked: boolean): void {
    const chosen = new Set(this.chosen());
    if (isChecked)
      chosen.add(tag);
    else
      chosen.delete(tag);
    this.choose(this.languages().map(t => t.value).filter(t => chosen.has(t)));
  }

  protected asNumber(value: JsonValue): number {
    return Object.isNumber(value) ? value : Number(this.definition().type.minimum);
  }

  protected asString(value: JsonValue): string {
    return String(value);
  }

  private commitNumber(field: HTMLInputElement): void {
    const value = field.valueAsNumber;
    const type = this.definition().type;
    if (Number.isNaN(value) || !type.accepts(value)) {
      this.drafted.emit(new TextEntry(field.value, Resources.formatNumberRange(type.minimum, type.maximum, type.step)));
      return;
    }
    this.drafted.emit(new TextEntry(field.value, null, value));
    if (!this.isPending() || value !== this.current())
      this.choose(value);
  }

  private commitText(field: HTMLInputElement): void {
    const value = field.value;
    if (this.isRequired() && String.isNullOrWhitespace(value)) {
      field.value = this.asString(this.definition().defaultValue);
      this.drafted.emit(undefined);
      this.reset.emit();
      return;
    }
    const refused = this.check()?.(value) ?? null;
    this.drafted.emit(new TextEntry(value, refused));
    if (Object.isNull(refused))
      this.choose(value);
  }
}
