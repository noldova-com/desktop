/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";

import { TabButton, TabMarker, TabMarkerPlacement, TabMarkerTone, TabStatus, TabTone } from "@noldova/ui.components.angular";

import { DocumentMarkerPlacement } from "../../../src/app/enums/document-marker-placement";
import { DocumentMarkerTone } from "../../../src/app/enums/document-marker-tone";
import { DocumentTone } from "../../../src/app/enums/document-tone";
import { DocumentLook } from "../../../src/app/models/document-look";

describe("DocumentLook", () => {
  const favicon = "data:image/png;base64,iVBORw0KGgo=";

  it("shows nothing of its own until it is given a part", () => {
    const look = DocumentLook.none;

    expect([look.image, look.imageGlyph, look.status, look.marker, look.tooltip, look.dimmed, look.button, look.buttonCommand, look.buttonRoom]).toEqual([null, null, null, null, null, null, null, null, false]);
  });

  it("takes each part it is given and keeps the others", () => {
    const look = DocumentLook.none.updated({ image: favicon, imageGlyph: "public" })
      .updated({ status: { glyph: "error", description: "Can't reach this page", tone: DocumentTone.Failed }, marker: { glyph: "subdirectory_arrow_right", label: "Opened from Plans" } })
      .updated({ tooltip: "Plans, in Garden" }).updated({ dimmed: "asleep" }).updated({});

    expect([look.image, look.imageGlyph, look.tooltip, look.dimmed]).toEqual([favicon, "public", "Plans, in Garden", "asleep"]);
    expect(look.status).toEqual(new TabStatus("error", "Can't reach this page", TabTone.Failed));
    expect(look.marker).toEqual(new TabMarker("subdirectory_arrow_right", "Opened from Plans", TabMarkerTone.Accent, TabMarkerPlacement.Start));
  });

  it("gives a marker each tone and placement it is given, the accent before the title without them, and a filled dot without a glyph", () => {
    const tones = [DocumentMarkerTone.Accent, DocumentMarkerTone.Neutral, DocumentMarkerTone.Warning, DocumentMarkerTone.Danger]
      .map(t => DocumentLook.none.updated({ marker: { glyph: "link", label: "From", tone: t } }).marker?.tone);
    const placements = [DocumentMarkerPlacement.Start, DocumentMarkerPlacement.Close]
      .map(t => DocumentLook.none.updated({ marker: { glyph: "link", label: "From", placement: t } }).marker?.placement);
    const dot = DocumentLook.none.updated({ marker: { glyph: null, label: "Unsaved changes", tone: DocumentMarkerTone.Warning, placement: DocumentMarkerPlacement.Close } }).marker;
    const plain = DocumentLook.none.updated({ marker: { glyph: null, label: "Unsaved changes" } }).marker;

    expect(tones).toEqual([TabMarkerTone.Accent, TabMarkerTone.Neutral, TabMarkerTone.Warning, TabMarkerTone.Danger]);
    expect(placements).toEqual([TabMarkerPlacement.Start, TabMarkerPlacement.Close]);
    expect([dot, plain]).toEqual([new TabMarker(null, "Unsaved changes", TabMarkerTone.Warning, TabMarkerPlacement.Close),
      new TabMarker(null, "Unsaved changes", TabMarkerTone.Accent, TabMarkerPlacement.Start)]);
  });

  it("removes each part given as null", () => {
    const look = DocumentLook.none.updated({ image: favicon, imageGlyph: "public", status: { glyph: "error", description: "Gone" }, marker: { glyph: "link", label: "From" }, button: { glyph: "volume_up", label: "Mute tab", description: "playing sound", command: "player.mute" }, buttonRoom: true })
      .updated({ tooltip: "Plans, in Garden", dimmed: "asleep" })
      .updated({ image: null, imageGlyph: null, status: null, marker: null, tooltip: null, dimmed: null, button: null, buttonRoom: false });

    expect([look.image, look.imageGlyph, look.status, look.marker, look.tooltip, look.dimmed, look.button, look.buttonCommand, look.buttonRoom]).toEqual([null, null, null, null, null, null, null, null, false]);
  });

  it("gives each tone its tab tone, and a status without one the neutral tone", () => {
    const tones = [DocumentTone.Neutral, DocumentTone.Ok, DocumentTone.Failed].map(t => DocumentLook.none.updated({ status: { glyph: "info", description: "Status", tone: t } }).status?.tone);

    expect([...tones, DocumentLook.none.updated({ status: { glyph: "info", description: "Status" } }).status?.tone]).toEqual([TabTone.Neutral, TabTone.Ok, TabTone.Failed, TabTone.Neutral]);
  });

  it("refuses an image that is not a data:image URL", () => {
    for (const image of ["https://example.com/favicon.ico", "data:text/html,<p>", "favicon.png", String.empty])
      expect(() => DocumentLook.none.updated({ image })).toThrowError(ArgumentException);
  });

  it("keeps a button with its command and its room through other changes, and neither button nor command for an icon the kit doesn't know", () => {
    const button = { glyph: "volume_up", label: "Mute tab", description: "playing sound", command: "player.mute" };
    const look = DocumentLook.none.updated({ button, buttonRoom: true }).updated({ dimmed: "asleep" }).withPictureOf(DocumentLook.none);
    const unknown = look.updated({ button: { ...button, glyph: "not_a_kit_icon" } });

    expect([look.button, look.buttonCommand, look.buttonRoom]).toEqual([new TabButton("volume_up", "Mute tab", "playing sound"), "player.mute", true]);
    expect([unknown.button, unknown.buttonCommand, unknown.buttonRoom]).toEqual([null, null, true]);
    for (const part of ["glyph", "label", "description", "command"])
      expect(() => DocumentLook.none.updated({ button: { ...button, [part]: " " } })).toThrowError(ArgumentException);
    expect([DocumentLook.changes({ button: null }), DocumentLook.changes({ buttonRoom: false })]).toEqual([true, true]);
  });

  it("draws no glyph, status or marker whose icon name the kit doesn't know", () => {
    const look = DocumentLook.none.updated({ imageGlyph: "not_a_kit_icon", status: { glyph: "not_a_kit_icon", description: "Gone" }, marker: { glyph: "not_a_kit_icon", label: "From" } });

    expect([look.imageGlyph, look.status, look.marker]).toEqual([null, null, null]);
  });

  it("refuses a blank glyph, status, marker, tooltip or reason a tab is dimmed", () => {
    expect(() => DocumentLook.none.updated({ imageGlyph: " " })).toThrowError(ArgumentException);
    expect(() => DocumentLook.none.updated({ status: { glyph: String.empty, description: "Gone" } })).toThrowError(ArgumentException);
    expect(() => DocumentLook.none.updated({ status: { glyph: "error", description: " " } })).toThrowError(ArgumentException);
    expect(() => DocumentLook.none.updated({ marker: { glyph: " ", label: "From" } })).toThrowError(ArgumentException);
    expect(() => DocumentLook.none.updated({ marker: { glyph: "link", label: String.empty } })).toThrowError(ArgumentException);
    expect(() => DocumentLook.none.updated({ marker: { glyph: null, label: " " } })).toThrowError(ArgumentException);
    expect(() => DocumentLook.none.updated({ tooltip: " " })).toThrowError(ArgumentException);
    expect(() => DocumentLook.none.updated({ dimmed: " " })).toThrowError(ArgumentException);
  });

  it("ignores the underline an older module still gives, even a blank one", () => {
    const older = { imageGlyph: "public", underline: " " };
    const look = DocumentLook.none.updated(older);

    expect([look.imageGlyph, Object.keys(look).includes("underline")]).toEqual(["public", false]);
  });

  it("tells whether a change names any part", () => {
    expect([DocumentLook.changes({}), DocumentLook.changes({ marker: null }), DocumentLook.changes({ image: favicon }), DocumentLook.changes({ tooltip: "Plans" }), DocumentLook.changes({ dimmed: null })])
      .toEqual([false, true, true, true, true]);
  });
});
