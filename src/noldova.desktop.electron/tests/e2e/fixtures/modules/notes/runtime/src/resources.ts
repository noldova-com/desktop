/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class Resources {
  public static readonly optionsMethod: string = "notes.options";
  public static readonly holdOptionsMethod: string = "notes.holdOptions";
  public static readonly heldOptionsMethod: string = "notes.heldOptions";
  public static readonly releaseOptionsMethod: string = "notes.releaseOptions";
  public static readonly sharePhotoMethod: string = "notes.sharePhoto";
  public static readonly shareTextMethod: string = "notes.shareText";
  public static readonly moveToTrashMethod: string = "notes.moveToTrash";
  public static readonly folderField: string = "folder";
  public static readonly nameField: string = "name";
  public static readonly waitForCancelMethod: string = "notes.waitForCancel";
  public static readonly cancelStartedMethod: string = "notes.cancelStarted";
  public static readonly cancelledMethod: string = "notes.cancelled";
  public static readonly recordLastClosedMethod: string = "notes.recordLastClosed";
  public static readonly abortEvent: string = "abort";
  public static readonly textFile: string = "note.txt";
  public static readonly textMediaType: string = "text/plain";
  public static readonly textLine: string = "A shared note, line ";
  public static readonly textLines: number = 50_000;
  public static readonly photoFile: string = "photo.png";
  public static readonly photoMediaType: string = "image/png";
  public static readonly photo: string = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
  public static readonly manyTabsMarker: string = "many-tabs";
  public static readonly longCountMarker: string = "long-count";
  public static readonly welcomeMarker: string = "welcome";
  public static readonly sessionsMarker: string = "sessions";
  public static readonly feedMarker: string = "feed";
  public static readonly boardMarker: string = "board";
  public static readonly mentionMarker: string = "mention";
  public static readonly wideMarker: string = "wide";
  public static readonly sectionsMarker: string = "sections";
  public static readonly noDocumentMarker: string = "no-document";
  public static readonly closeWindowMarker: string = "close-window";
  public static readonly lastClosedFile: string = "last-closed.txt";
  public static readonly lastClosedField: string = "lastClosed";
  public static readonly undoMarker: string = "undo";
  public static readonly tabRowMarker: string = "tab-row";
  public static readonly cancelMarker: string = "cancel";
  public static readonly questionMarker: string = "question";
  public static readonly holdFirstOptionsMarker: string = "hold-first-options";
  public static readonly folderScope: string = "notes.folder";
  public static readonly noteScope: string = "notes.entry";
  public static readonly inbox: string = "inbox";
  public static readonly inboxNotes: readonly string[] = ["1", "2"];
}
