/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component } from "@angular/core";

import { MentionCandidate, MentionFieldDirective } from "@noldova/ui.components.angular";

@Component({
  selector: "nol-notes-mention",
  imports: [MentionFieldDirective],
  templateUrl: "./notes-mention.component.html"
})
export class NotesMentionComponent {
  private static readonly IMAGE: string = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1' height='1'/%3E";

  protected readonly people: readonly MentionCandidate[] = [
    new MentionCandidate("1", "Ada", { image: NotesMentionComponent.IMAGE }),
    new MentionCandidate("2", "Grace", { image: NotesMentionComponent.IMAGE })
  ];
}
