/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Component, computed, DestroyRef, effect, inject, input, type InputSignal, type Signal, signal, type WritableSignal } from "@angular/core";

import { KeptText, QualifiedName, SettingScope } from "@noldova/desktop.protocol";
import { type IWindowPartContext, WindowPartTokens } from "@noldova/desktop.window";
import { DialogService } from "@noldova/ui.components.angular";

import { NotesState } from "../../notes-state";
import { NotesDialogComponent } from "../notes-dialog/notes-dialog.component";

@Component({
  selector: "nol-notes-note",
  templateUrl: "./note.component.html"
})
export class NoteComponent {
  private static readonly WRAPS_LINES: string = "notes.wrapsLines";
  private static readonly PRIVATE: string = "Private: ";
  private static readonly INBOX: SettingScope = new SettingScope(QualifiedName.parse("notes.folder"), "inbox");

  public readonly instance: InputSignal<string> = input.required<string>();
  public readonly title: InputSignal<string> = input.required<string>();

  protected readonly runtime: Signal<string> = NotesState.runtime;
  protected readonly continued: Signal<number> = NotesState.continued;
  protected readonly saving: Signal<string> = NotesState.saving;
  protected readonly savings: readonly ["saves" | "fails" | "hangs", string][] = [["saves", "Save normally"], ["fails", "Fail saving"], ["hangs", "Never finish saving"]];
  protected readonly sections: readonly string[] = ["Context", "Goals", "Decisions", "Open questions", "Risks", "Timeline", "Owners", "Dependencies", "Testing", "Rollout", "Follow-ups", "Notes from review"];
  protected readonly wrapping: WritableSignal<string> = signal(String.empty);
  protected readonly working: WritableSignal<boolean> = signal(false);
  protected readonly summaryText: WritableSignal<string> = signal(String.empty);
  private readonly context: IWindowPartContext = inject(WindowPartTokens.context);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly note: Signal<SettingScope> = computed(() => new SettingScope(QualifiedName.parse("notes.entry"), this.instance()));
  private reads: number = 0;
  private releaseSummary: (() => void) | undefined;
  private clearWorking: () => void = () => undefined;

  public constructor() {
    this.releaseSummary = undefined;
    inject(DestroyRef).onDestroy(() => this.releaseSummary?.());
    effect(() => this.readWrapping(this.note()));
    effect(() => void this.restoreSummaryAsync(this.instance()));
    inject(DestroyRef).onDestroy(this.context.onSettingChanged(NoteComponent.WRAPS_LINES, () => this.readWrapping(this.note())));
    inject(DestroyRef).onDestroy(() => this.clearWorking());
  }

  protected editSummary(value: string): void {
    this.summaryText.set(value);
    if (value.length > 0)
      this.releaseSummary ??= value.startsWith(NoteComponent.PRIVATE)
        ? this.context.registerUnsavedText()
        : this.context.registerUnsavedText(() => new KeptText(this.instance(), `Your summary of “${this.title()}”`, this.summaryText()));
    else {
      this.releaseSummary?.();
      this.releaseSummary = undefined;
    }
  }

  protected toggleWorking(): void {
    if (this.working())
      this.clearWorking();
    else
      this.clearWorking = this.context.markWorking("notes.note", this.instance());
    this.working.update(t => !t);
  }

  protected wrapNote(): void {
    void this.context.writeSettingAsync(NoteComponent.WRAPS_LINES, true, this.note());
  }

  protected resetNote(): void {
    void this.context.resetSettingAsync(NoteComponent.WRAPS_LINES, this.note());
  }

  protected wrapInbox(): void {
    void this.context.writeSettingAsync(NoteComponent.WRAPS_LINES, true, NoteComponent.INBOX);
  }

  protected resetInbox(): void {
    void this.context.resetSettingAsync(NoteComponent.WRAPS_LINES, NoteComponent.INBOX);
  }

  protected saveBy(saving: "saves" | "fails" | "hangs"): void {
    NotesState.saving.set(saving);
  }

  protected openDialog(): void {
    this.dialogs.open(NotesDialogComponent, ".nol-notes-dialog-name");
  }

  protected openHelp(): void {
    void this.context.openLinkAsync("https://example.com/help");
  }

  private async restoreSummaryAsync(instance: string): Promise<void> {
    const kept = (await this.context.readKeptTextsAsync()).filter(t => t.key === instance);
    if (kept.length === 0 || this.summaryText().length > 0)
      return;
    this.editSummary(kept.map(t => t.text).join("\n"));
    await this.context.forgetKeptTextAsync(instance);
  }

  private readWrapping(note: SettingScope): void {
    const read = ++this.reads;
    const show = (text: string): void => {
      if (read === this.reads)
        this.wrapping.set(text);
    };
    this.context.readSettingAsync(NoteComponent.WRAPS_LINES, note).then(
      t => show(`Wraps lines: ${t.value === true ? "yes" : "no"}, ${t.isSet ? "set for this note" : "not set for this note"}`),
      (error: unknown) => show(`The runtime did not answer: ${String(error)}`));
  }
}
