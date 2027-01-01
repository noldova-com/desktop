/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { DomType } from "./dom-type.js";
import { EditTarget } from "./edit-target.js";

export class CompositionHold {
  public readonly code: string;
  public readonly release: () => void;

  private constructor(code: string, release: () => void) {
    this.code = code;
    this.release = release;
  }

  public static start(event: KeyboardEvent): CompositionHold | null {
    const field = event.composedPath()[0];
    if (DomType.is(field, HTMLInputElement) || DomType.is(field, HTMLTextAreaElement)) {
      if (field.readOnly)
        return null;
      field.readOnly = true;
      return new CompositionHold(event.code, () => {
        field.readOnly = false;
      });
    }
    if (!DomType.is(field, HTMLElement) || !field.isContentEditable)
      return null;
    const document = field.ownerDocument;
    const target = EditTarget.capture(field, document);
    const mode = field.contentEditable;
    field.contentEditable = String(false);
    return new CompositionHold(event.code, () => {
      field.contentEditable = mode;
      if (document.activeElement === document.body || document.activeElement === field)
        target.restore(document);
    });
  }
}
