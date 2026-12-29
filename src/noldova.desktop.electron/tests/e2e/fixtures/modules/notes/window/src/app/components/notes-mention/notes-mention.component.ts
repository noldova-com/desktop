/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, inject } from "@angular/core";

import { type IWindowPartContext, WindowPartTokens } from "@noldova/desktop.window";
import { MentionCandidate, MentionFieldDirective, MenuComponent, MenuItemComponent, MenuTriggerDirective } from "@noldova/ui.components.angular";

@Component({
  selector: "nol-notes-mention",
  imports: [MentionFieldDirective, MenuComponent, MenuItemComponent, MenuTriggerDirective],
  templateUrl: "./notes-mention.component.html"
})
export class NotesMentionComponent {
  private static readonly IMAGE: string = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1' height='1'/%3E";

  private readonly context: IWindowPartContext = inject(WindowPartTokens.context);

  protected readonly people: readonly MentionCandidate[] = [
    new MentionCandidate("1", "Ada", { image: NotesMentionComponent.IMAGE }),
    new MentionCandidate("2", "Grace", { image: NotesMentionComponent.IMAGE })
  ];

  protected paste(field: HTMLTextAreaElement): void {
    field.focus();
    void this.context.runCommandAsync("desktop.paste", null);
  }
}
