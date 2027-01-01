/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import type { JsonObject, JsonReader } from "@noldova/context.json";

import { type IconName, TabButton, TabMarker, TabMarkerPlacement, TabMarkerTone, TabStatus, TabTone } from "@noldova/ui.components.angular";

import { DocumentMarkerPlacement } from "../enums/document-marker-placement.js";
import { DocumentMarkerTone } from "../enums/document-marker-tone.js";
import { DocumentTone } from "../enums/document-tone.js";
import type { IDocumentButton } from "../interfaces/i-document-button.js";
import type { IDocumentUpdate } from "../interfaces/i-document-update.js";
import type { IDocumentMarker } from "../interfaces/i-document-marker.js";
import type { IDocumentStatus } from "../interfaces/i-document-status.js";
import { KnownIcon } from "./known-icon.js";
import { Resources } from "../../resources.js";

export class DocumentLook {
  public static readonly none: DocumentLook = new DocumentLook(null, null, null, null, null, null, null, String.empty, false);

  private static readonly TONES: Readonly<Record<DocumentTone, TabTone>> = {
    [DocumentTone.Neutral]: TabTone.Neutral,
    [DocumentTone.Ok]: TabTone.Ok,
    [DocumentTone.Failed]: TabTone.Failed
  };

  private static readonly MARKER_TONES: Readonly<Record<DocumentMarkerTone, TabMarkerTone>> = {
    [DocumentMarkerTone.Accent]: TabMarkerTone.Accent,
    [DocumentMarkerTone.Neutral]: TabMarkerTone.Neutral,
    [DocumentMarkerTone.Warning]: TabMarkerTone.Warning,
    [DocumentMarkerTone.Danger]: TabMarkerTone.Danger
  };

  private static readonly MARKER_PLACEMENTS: Readonly<Record<DocumentMarkerPlacement, TabMarkerPlacement>> = {
    [DocumentMarkerPlacement.Start]: TabMarkerPlacement.Start,
    [DocumentMarkerPlacement.Close]: TabMarkerPlacement.Close
  };

  public readonly image: string | null;
  public readonly imageGlyph: IconName | null;
  public readonly status: TabStatus | null;
  public readonly marker: TabMarker | null;
  public readonly tooltip: string | null;
  public readonly dimmed: string | null;
  public readonly button: TabButton | null;
  public readonly buttonCommand: string;
  public readonly buttonRoom: boolean;

  private constructor(image: string | null, imageGlyph: IconName | null, status: TabStatus | null, marker: TabMarker | null, tooltip: string | null, dimmed: string | null,
    button: TabButton | null, buttonCommand: string, buttonRoom: boolean) {
    this.image = image;
    this.imageGlyph = imageGlyph;
    this.status = status;
    this.marker = marker;
    this.tooltip = tooltip;
    this.dimmed = dimmed;
    this.button = button;
    this.buttonCommand = buttonCommand;
    this.buttonRoom = buttonRoom;
  }

  public static validate(change: IDocumentUpdate): void {
    DocumentLook.none.updated(change);
  }

  public static changes(change: IDocumentUpdate): boolean {
    return [change.image, change.imageGlyph, change.status, change.marker, change.tooltip, change.dimmed, change.button, change.buttonRoom].some(t => !Object.isUndefined(t));
  }

  public static changesPicture(change: IDocumentUpdate): boolean {
    return [change.image, change.imageGlyph].some(t => !Object.isUndefined(t));
  }

  public static fromPicture(json: JsonReader): DocumentLook {
    return DocumentLook.none.updated({ image: json.readNullableString(Resources.imageField), imageGlyph: json.readNullableString(Resources.imageGlyphField) });
  }

  public toPicture(): JsonObject {
    return { [Resources.imageField]: this.image, [Resources.imageGlyphField]: this.imageGlyph };
  }

  public withPictureOf(look: DocumentLook): DocumentLook {
    return new DocumentLook(look.image, look.imageGlyph, this.status, this.marker, this.tooltip, this.dimmed, this.button, this.buttonCommand, this.buttonRoom);
  }

  public updated(change: IDocumentUpdate): DocumentLook {
    const button = Object.isUndefined(change.button) ? this.button : DocumentLook.toButton(change.button);
    const command = change.button?.command ?? String.empty;
    return new DocumentLook(
      Object.isUndefined(change.image) ? this.image : DocumentLook.requireImage(change.image),
      Object.isUndefined(change.imageGlyph) ? this.imageGlyph : KnownIcon.of(DocumentLook.requireText(change.imageGlyph, Resources.imageGlyphParameter)),
      Object.isUndefined(change.status) ? this.status : DocumentLook.toStatus(change.status),
      Object.isUndefined(change.marker) ? this.marker : DocumentLook.toMarker(change.marker),
      Object.isUndefined(change.tooltip) ? this.tooltip : DocumentLook.requireText(change.tooltip, Resources.tooltipParameter),
      Object.isUndefined(change.dimmed) ? this.dimmed : DocumentLook.requireText(change.dimmed, Resources.dimmedParameter),
      button,
      Object.isUndefined(change.button) ? this.buttonCommand : Object.isNull(button) ? String.empty : command,
      change.buttonRoom ?? this.buttonRoom);
  }

  private static requireImage(image: string | null): string | null {
    if (!Object.isNull(image) && !Resources.documentImagePattern.test(image))
      throw new ArgumentException(Resources.invalidDocumentImage, Resources.imageParameter);
    return image;
  }

  private static requireText(text: string | null, parameter: string): string | null {
    if (!Object.isNull(text))
      ArgumentException.throwIfNullOrWhitespace(text, parameter);
    return text;
  }

  private static toStatus(status: IDocumentStatus | null): TabStatus | null {
    if (Object.isNull(status))
      return null;
    ArgumentException.throwIfNullOrWhitespace(status.glyph, Resources.statusParameter);
    ArgumentException.throwIfNullOrWhitespace(status.description, Resources.statusParameter);
    const glyph = KnownIcon.of(status.glyph);
    return Object.isNull(glyph) ? null : new TabStatus(glyph, status.description, DocumentLook.TONES[status.tone ?? DocumentTone.Neutral]);
  }

  private static toButton(button: IDocumentButton | null): TabButton | null {
    if (Object.isNull(button))
      return null;
    for (const text of [button.glyph, button.label, button.description, button.command])
      ArgumentException.throwIfNullOrWhitespace(text, Resources.buttonParameter);
    const glyph = KnownIcon.of(button.glyph);
    return Object.isNull(glyph) ? null : new TabButton(glyph, button.label, button.description);
  }

  private static toMarker(marker: IDocumentMarker | null): TabMarker | null {
    if (Object.isNull(marker))
      return null;
    ArgumentException.throwIfNullOrWhitespace(marker.label, Resources.markerParameter);
    const tone = DocumentLook.MARKER_TONES[marker.tone ?? DocumentMarkerTone.Accent];
    const placement = DocumentLook.MARKER_PLACEMENTS[marker.placement ?? DocumentMarkerPlacement.Start];
    if (Object.isNull(marker.glyph))
      return new TabMarker(null, marker.label, tone, placement);
    ArgumentException.throwIfNullOrWhitespace(marker.glyph, Resources.markerParameter);
    const glyph = KnownIcon.of(marker.glyph);
    return Object.isNull(glyph) ? null : new TabMarker(glyph, marker.label, tone, placement);
  }
}
