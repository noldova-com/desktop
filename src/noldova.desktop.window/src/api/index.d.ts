/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ComponentRef, InjectionToken, Signal, Type } from "@angular/core";
import type { Exception, ExceptionOptions } from "@noldova/context.exceptions";
import type { JsonObject, JsonValue } from "@noldova/context.json";
import type {
  AgentControlState, KeptText, KeyChord, NotificationPost, SettingEntry, SettingOption, SettingScope, WebViewDownload, WebViewDownloads, WebViewEvent,
  WebViewNavigation, WebViewPane, WebViewPermissionAnswer, WebViewSitePermission, WebViewSleepAnswer, WebViewToolsDock, WebViewZooms
} from "@noldova/desktop.protocol";
import type { LinkGesture } from "@noldova/ui.components.angular";

/**
 * How the person opened a link: a plain click or Enter, the same with Ctrl
 * or Cmd held, or the middle button. It is the UI kit's own enum, so a part
 * passes the `gesture` of the kit's `linkOpen` event as it is.
 */
export { LinkGesture } from "@noldova/ui.components.angular";

/**
 * Whether the shell pads the page a view or document shows. The shell pads
 * every page by default, 0.75rem at the sides in the default theme, so the
 * page's content starts where its tab's icon does, and at the top and bottom
 * by where the page shows: 1rem in the middle or a dialog and 0.5rem in a
 * dock, so a view moved into the middle is padded as a document. A page
 * that runs edge to edge, such as a terminal or a code editor, turns it off at
 * any of three levels: its module for all of its views and documents, its
 * declaration, or the page itself at runtime. The page's choice wins over its
 * declaration's, and the declaration's over its module's.
 */
export declare enum ContentPadding {
  /**
   * The shell's padding for the place the page shows in.
   */
  Default = "Default",

  /**
   * No padding: the page reaches the edges of its panel.
   */
  None = "None"
}

/**
 * How far up an accent edge's sides reach on the card around a view's tab
 * group, as {@link IWindowPartContext.showViewAccentEdge} takes it.
 */
export declare enum AccentEdgeReach {
  /**
   * The whole card: the sides run up beside the tab row to the card's
   * rounded top corners, and `Top` marks the card's top edge.
   */
  Card = "Card",

  /**
   * The content below the tab row: the sides start at the content's top with
   * corners rounded at the small radius, so they meet the rounded top a view
   * draws there, and `Top` marks the line between the tab row and the
   * content, so the four sides frame the content alone.
   */
  Content = "Content"
}

/**
 * A side of the card around a view's tab group, as
 * {@link IWindowPartContext.showViewAccentEdge} names it; start and end follow
 * the window's writing direction.
 */
export declare enum AccentEdgeSide {
  /**
   * The card's top edge.
   */
  Top = "Top",

  /**
   * The card's edge at the end of a line: the right in a left-to-right window.
   */
  End = "End",

  /**
   * The card's bottom edge.
   */
  Bottom = "Bottom",

  /**
   * The card's edge at the start of a line: the left in a left-to-right window.
   */
  Start = "Start"
}

/**
 * The docks a view can belong to.
 */
export declare enum DockSide {
  /**
   * The dock at the window's start.
   */
  Left = "Left",

  /**
   * The dock at the window's end.
   */
  Right = "Right",

  /**
   * The dock along the window's bottom.
   */
  Bottom = "Bottom"
}

/**
 * What became of a file {@link IWindowPartContext.saveFileAsync} asked to save.
 */
export declare enum FileSaveOutcome {
  /**
   * The bytes were written to the file the person chose.
   */
  Saved = "Saved",

  /**
   * The person cancelled the save dialog, or the window closed while it was
   * open; nothing was written.
   */
  Cancelled = "Cancelled",

  /**
   * The request was refused, or the file could not be written; Noldova
   * Noldova Desktop's log says why.
   */
  Failed = "Failed"
}

/**
 * Where a web link opens: in the in-app browser a window part registered
 * with {@link IWindowPartContext.registerInAppBrowser}, or in the person's
 * own browser.
 */
export declare enum LinkPlace {
  /**
   * In the in-app browser; with none registered, the link opens in the
   * system's browser instead.
   */
  InApp = "InApp",

  /**
   * In the system's own application, the person's browser for a web link.
   */
  System = "System"
}

/**
 * What the app's own microphone does, as {@link IWindowMicrophone.state} gives it.
 */
export declare enum MicrophoneState {
  /**
   * This app, or this system, has no microphone for its window.
   */
  Unavailable = "Unavailable",

  /**
   * It doesn't listen.
   */
  Off = "Off",

  /**
   * It was started from this window and no sound came yet, such as while the
   * system asks the person.
   */
  Starting = "Starting",

  /**
   * It listens for this window.
   */
  Listening = "Listening",

  /**
   * It is in use from another window of the app.
   */
  Elsewhere = "Elsewhere"
}

/**
 * The tone of a status bar item's text and icon, which colours them.
 */
export declare enum StatusBarItemTone {
  /**
   * The status bar's text colour for the text, and the design's softer icon
   * colour for the icon.
   */
  Neutral = "Neutral",

  /**
   * The design's muted text colour, for an item that is quieter than the
   * others, such as one that only reports.
   */
  Muted = "Muted"
}

/**
 * The side of the status bar an item stands on.
 */
export declare enum StatusBarSide {
  /**
   * The start of the status bar.
   */
  Left = "Left",

  /**
   * The end of the status bar, before the shell's own items.
   */
  Right = "Right"
}

/**
 * The side of the window's top row an action stands on.
 */
export declare enum TopBarSide {
  /**
   * After the Back and Forward buttons and before the layout menu.
   */
  Start = "Start",

  /**
   * Beside the window controls and the breadcrumb of the document area's
   * active tab.
   */
  End = "End"
}

/**
 * What ended a wait for the person's next click or Escape in a view's page.
 */
export declare enum WebViewDismissal {
  /**
   * The person pressed a mouse button or touched the page, which got the press
   * too.
   */
  Click = "Click",

  /**
   * The person pressed Escape in the page, which didn't get it.
   */
  Escape = "Escape",

  /**
   * The view shows another document.
   */
  Navigation = "Navigation"
}

/**
 * The base of every exception the window throws or rejects with, such as the
 * one {@link IWindowPartContext} gives when a part reads another module's
 * setting, so a part catches the window's failures apart from its own.
 */
export declare abstract class WindowException extends Exception {
  /**
   * The exception's name, which each concrete exception sets to its own class
   * name, written out, so that a minified build keeps it.
   */
  public override readonly name: string;

  /**
   * Creates the exception, for the window's own exceptions to call.
   *
   * @param message A sentence describing the failure.
   * @param options The preceding failure, if any.
   *
   * @example
   * ```ts
   * import { WindowException } from "@noldova/desktop.window";
   *
   * export function isWindowFailure(error: unknown): boolean {
   *   return error instanceof WindowException;
   * }
   * ```
   */
  protected constructor(message: string, options?: ExceptionOptions);
}

/**
 * The exception {@link IWindowPartContext.openFileAsync} rejects with when the
 * window refuses to open a file, such as a program or a script, or the system
 * cannot open it, so a part tells that refusal apart from other failures.
 */
export declare class FileNotOpenedException extends WindowException {
  /**
   * The exception's name, `FileNotOpenedException`.
   */
  public override readonly name: string;

  /**
   * Why the file wasn't opened, as the main process gave it, such as that only
   * documents and text files open.
   */
  public readonly reason: string;

  /**
   * Creates the exception, for the window to throw.
   *
   * @param productName The app's name, which the message starts with.
   * @param reason Why the file wasn't opened.
   * @example
   * ```ts
   * import { FileNotOpenedException } from "@noldova/desktop.window";
   *
   * export function readRefusal(error: unknown): string | null {
   *   return error instanceof FileNotOpenedException ? error.reason : null;
   * }
   * ```
   */
  public constructor(productName: string, reason: string);
}

/**
 * The exception {@link IWindowPartContext.showInFolderAsync} rejects with when
 * the window refuses to show a file in its folder, such as a path no file can
 * be read at, or a network or device path, so a part tells that refusal apart
 * from other failures.
 */
export declare class FileNotShownException extends WindowException {
  /**
   * The exception's name, `FileNotShownException`.
   */
  public override readonly name: string;

  /**
   * Why the file wasn't shown, as the main process gave it, such as that no
   * file can be read at the path.
   */
  public readonly reason: string;

  /**
   * Creates the exception, for the window to throw.
   *
   * @param productName The app's name, which the message starts with.
   * @param reason Why the file wasn't shown.
   * @example
   * ```ts
   * import { FileNotShownException } from "@noldova/desktop.window";
   *
   * export function readRefusal(error: unknown): string | null {
   *   return error instanceof FileNotShownException ? error.reason : null;
   * }
   * ```
   */
  public constructor(productName: string, reason: string);
}

/**
 * The exception {@link IWindowPartContext.registerInAppBrowser} throws when
 * another part is already the in-app browser, so a part tells a taken in-app
 * browser apart from other failures.
 */
export declare class InAppBrowserTakenException extends WindowException {
  /**
   * The exception's name, `InAppBrowserTakenException`.
   */
  public override readonly name: string;

  /**
   * Creates the exception, for the window to throw.
   *
   * @example
   * ```ts
   * import { InAppBrowserTakenException, type IInAppBrowser, type IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function tryRegisterBrowser(context: IWindowPartContext, browser: IInAppBrowser): (() => void) | null {
   *   try {
   *     return context.registerInAppBrowser(browser);
   *   } catch (error) {
   *     if (error instanceof InAppBrowserTakenException)
   *       return null;
   *     throw error;
   *   }
   * }
   * ```
   */
  public constructor();
}

/**
 * The exception {@link IWindowPartContext.requestAsync} rejects with when the
 * runtime refuses or fails the request, so a part reads the failure's code and
 * the details its module's runtime part gave, such as which note was missing.
 */
export declare class RuntimeRequestException extends WindowException {
  /**
   * The exception's name: `RuntimeRequestException`, or
   * `RuntimeDisconnectedException` once the runtime is gone, when the window
   * throws its own subclass; `instanceof RuntimeRequestException` holds for both.
   */
  public override readonly name: string;

  /**
   * The failure's code, one of `FailureCode`'s values from
   * `@noldova/desktop.protocol`: the one the runtime part's method failed with,
   * such as `NotFound`, or `Disconnected` once the runtime is gone.
   */
  public readonly code: string;

  /**
   * The failure's details, as the runtime part's method gave them with its
   * failure, or `undefined` when it gave none.
   */
  public readonly details: JsonObject | undefined;

  /**
   * Creates the exception, for the window to throw, and for a part's specs to
   * reject a fake request with, as the testing package's
   * `FakeWindowPartContext.requestAsync` shows.
   *
   * @param code The failure's code.
   * @param message A sentence describing the failure.
   * @param details The failure's details, if any.
   * @example
   * ```ts
   * import { JsonReader } from "@noldova/context.json";
   * import { FailureCode } from "@noldova/desktop.protocol";
   * import { RuntimeRequestException } from "@noldova/desktop.window";
   *
   * export function readMissingNote(error: unknown): string | null {
   *   if (!(error instanceof RuntimeRequestException) || error.code !== FailureCode.NotFound || error.details === undefined)
   *     return null;
   *   return JsonReader.fromValue(error.details).readString("path");
   * }
   * ```
   */
  public constructor(code: string, message: string, details?: JsonObject);
}

/**
 * The exception {@link IWindowPartContext.registerPathOpener} throws when
 * another part already opens the path the app was launched with in the
 * window, so a part tells a taken opener apart from other failures.
 */
export declare class PathOpenerTakenException extends WindowException {
  /**
   * The exception's name, `PathOpenerTakenException`.
   */
  public override readonly name: string;

  /**
   * Creates the exception, for the window to throw.
   *
   * @example
   * ```ts
   * import { PathOpenerTakenException, type IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function tryOpenPaths(context: IWindowPartContext, open: (path: string) => void): (() => void) | null {
   *   try {
   *     return context.registerPathOpener(open);
   *   } catch (error) {
   *     if (error instanceof PathOpenerTakenException)
   *       return null;
   *     throw error;
   *   }
   * }
   * ```
   */
  public constructor();
}

/**
 * The exception {@link IWindowPartContext.provideUndo} throws when another
 * part already provides Undo in the window, so a part tells a taken Undo apart
 * from other failures.
 */
export declare class UndoProviderTakenException extends WindowException {
  /**
   * The exception's name, `UndoProviderTakenException`.
   */
  public override readonly name: string;

  /**
   * Creates the exception, for the window to throw.
   *
   * @example
   * ```ts
   * import { UndoProviderTakenException, type IUndoProvider, type IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function tryProvideUndo(context: IWindowPartContext, provider: IUndoProvider): (() => void) | null {
   *   try {
   *     return context.provideUndo(provider);
   *   } catch (error) {
   *     if (error instanceof UndoProviderTakenException)
   *       return null;
   *     throw error;
   *   }
   * }
   * ```
   */
  public constructor();
}

/**
 * The key that runs a command, as {@link IWindowPartContext.keyOf} reads it.
 */
export interface ICommandKey {
  /**
   * The key as the window's menus show it on this platform, such as `⌥⌘N` on
   * macOS and `Ctrl+Alt+N` elsewhere.
   */
  readonly label: string;

  /**
   * The key in the form of the `aria-keyshortcuts` attribute, such as
   * `Alt+Meta+N` on macOS and `Control+Alt+N` elsewhere.
   */
  readonly ariaKeyShortcuts: string;
}

/**
 * A group of tabs that a module keeps while it is closed.
 *
 * @example
 * ```ts
 * import type { IKeptTabGroup } from "@noldova/desktop.window";
 *
 * export function describe(group: IKeptTabGroup): string {
 *   return `${group.name}, ${group.instances.length} tabs`;
 * }
 * ```
 */
export interface IKeptTabGroup {
  /**
   * The name the person gave it, empty for none.
   */
  readonly name: string;

  /**
   * The name of its color, such as `Green`.
   */
  readonly color: string;

  /**
   * The instances of its documents, in their order.
   */
  readonly instances: readonly string[];
}

/**
 * How {@link IWindowPartContext.openDocument} opens a document.
 */
export interface IDocumentOptions {
  /**
   * Whether the document opens as a preview, which the next preview in its
   * group replaces until the person keeps it; false when left out. The
   * shared setting `desktop.previewTabs` turns previews off, and then every
   * document opens as an ordinary tab.
   */
  readonly preview?: boolean;

  /**
   * The segments shown before the title in the window row while the
   * document is active, such as its project and folder, outermost first;
   * none when left out. Segments are text and must not be blank.
   */
  readonly breadcrumb?: readonly string[];

  /**
   * A glyph shown before the breadcrumb in the window row, before the title
   * when there are no segments, such as a folder for a project; none when
   * left out. It must not be blank.
   */
  readonly breadcrumbIcon?: string;

  /**
   * A small image the tab shows before its title, in place of its glyph,
   * such as a site's favicon, drawn 0.875rem square with rounded corners. It
   * is a `data:image/...` URL, since the window loads no other images; the
   * part fetches it itself. Decorative: the title names the tab. Left out,
   * an open document keeps the image it shows, and one that isn't open has
   * none.
   */
  readonly image?: string;

  /**
   * The glyph the tab shows in the image's place while there is no image,
   * while it loads, after it fails and in forced colours, such as `public`
   * for a web page. Left out, an open document keeps the glyph it was given;
   * one that isn't open shows `public` with an image and the document's glyph
   * without one. It must not be blank.
   */
  readonly imageGlyph?: string;

  /**
   * A status the tab shows before its title in place of its image, such as
   * a page that can't be reached. Left out, an open document keeps its
   * status, and one that isn't open has none.
   */
  readonly status?: IDocumentStatus;

  /**
   * A marker the tab shows first, in the accent colour, with its own
   * tooltip, such as where the document was opened from. Left out, an open
   * document keeps its marker, and one that isn't open has none.
   */
  readonly marker?: IDocumentMarker;

  /**
   * A button the tab shows before its close button, such as a speaker that
   * mutes the page. Left out, an open document keeps its button, and one that
   * isn't open has none. The window doesn't keep it for the next start. A
   * folded panel of tabs, which shows their images alone, shows no button, and
   * the tab's accessible name keeps what the button tells.
   */
  readonly button?: IDocumentButton;

  /**
   * Whether the tab keeps the room for a button while it shows none, so the tab
   * and its title don't move when one comes or goes. Left out, an open document
   * keeps what it was given, and one that isn't open keeps no room.
   */
  readonly buttonRoom?: boolean;

  /**
   * The tab's tooltip, for a title that doesn't say everything, such as a
   * short name whose tooltip tells where it belongs. It shows whenever the
   * pointer or the keyboard focus rests on the tab, and a screen reader reads
   * it after the tab's name; the tab's row in the list of all tabs does the
   * same. It stands in place of the title's own tooltip, so let it say the
   * title too, since a long one is cut. Left out, an open document keeps its
   * tooltip, and one that isn't open has none: a tab without one shows its
   * title as the tooltip only while it is cut. It must not be blank.
   */
  readonly tooltip?: string;

  /**
   * Why the tab is dimmed, such as "asleep" for a page that gave its memory
   * back until the person selects it: its image, glyph and title are drawn
   * at 60 %, its Close is not, and the reason joins the tab's accessible
   * name right after the title. The window doesn't keep it for the next
   * start. Left out, an open document keeps it, and one that isn't open has
   * none. It must not be blank.
   */
  readonly dimmed?: string;

  /**
   * Ignored: a document tab no longer carries an underline. It goes at the
   * next minor version.
   *
   * @deprecated Leave it out.
   */
  readonly underline?: string;

  /**
   * The instance of an open document of the same name that the new document
   * opens right after, in that document's group, such as the page that asked
   * for a new one. A preview there replaces that group's preview, and opens
   * right after this document only when the group has none. When no document
   * of the same name and instance is open, the document opens as when this is
   * left out, at the end of the active group; a document that is already open
   * is only activated where it is.
   */
  readonly after?: string;

  /**
   * Whether the document becomes its group's active tab, as when the person
   * chooses it; true when left out. When false, the document joins its group's
   * tabs without becoming active, the group stays as it was, and the focus
   * stays where it is, such as a page an agent opens beside the one the person
   * reads; an open document stays where it is, behind the active tab. A preview
   * replaces the group's preview only when that preview isn't the active tab,
   * which otherwise stays open as an ordinary tab. A document opened into an
   * empty group still becomes that group's active tab.
   */
  readonly activate?: boolean;
}

/**
 * The tone of a document's marker, which colours its glyph or dot with the
 * kit's colour tokens.
 */
export declare enum DocumentMarkerTone {
  /**
   * The accent colour, as a marker has by default.
   */
  Accent = "Accent",

  /**
   * The colour of the tab's icons.
   */
  Neutral = "Neutral",

  /**
   * The status colour of a warning.
   */
  Warning = "Warning",

  /**
   * The status colour of an error.
   */
  Danger = "Danger"
}

/**
 * Where a document's marker sits on its tab.
 */
export declare enum DocumentMarkerPlacement {
  /**
   * Before the title, as a marker sits by default.
   */
  Start = "Start",

  /**
   * In the close button's place, which the close button takes back while the
   * pointer is over the tab or the tab has the keyboard focus; closing it
   * runs the document's close checks as the close button always does.
   */
  Close = "Close"
}

/**
 * The tone of a document's status glyph, which colours it.
 */
export declare enum DocumentTone {
  /**
   * The tab's text colour.
   */
  Neutral = "Neutral",

  /**
   * The status colour of success.
   */
  Ok = "Ok",

  /**
   * The status colour of failure, such as a page that can't be reached.
   */
  Failed = "Failed"
}

/**
 * What {@link IWindowPartContext.onPlaceShown} may ask about a document's
 * places. Each answer is read at once, and an error thrown is reported and
 * counts as no answer.
 */
export interface IDocumentPlacesOptions {
  /**
   * Tells where the person is in an open document, in the form
   * {@link IWindowPartContext.recordPlace} takes. The window asks before the
   * person goes elsewhere: before Back or Forward, before a place is recorded
   * and right after another tab took the document's place in front, but not
   * while the `show` that brought the person there still works. Back then
   * returns there. Once the person jumped or went elsewhere, or the place was
   * taken out, the window may ask again though that `show` still works.
   *
   * @param instance Which of the document's instances.
   * @returns The place; undefined while the document has none to tell, such
   * as while it still loads or doesn't show the place asked for yet, and Back then returns to what the history holds,
   * the place recorded last or only the document's tab.
   * @example
   * ```ts
   * import type { IDocumentPlacesOptions } from "@noldova/desktop.window";
   *
   * export function lineOptions(lineOf: (note: string) => number | undefined): IDocumentPlacesOptions {
   *   return { currentPlace: instance => lineOf(instance)?.toString() };
   * }
   * ```
   */
  currentPlace?(instance: string): string | undefined;

  /**
   * Tells whether two places of one instance are so near each other that
   * they count as one, such as two lines on the same screen. Equal places
   * always do, and without this only they do.
   *
   * @param place One place.
   * @param other The other place.
   * @returns Whether they count as one.
   * @example
   * ```ts
   * import type { IDocumentPlacesOptions } from "@noldova/desktop.window";
   *
   * export const options: IDocumentPlacesOptions = { isNear: (place, other) => Math.abs(Number(place) - Number(other)) < 10 };
   * ```
   */
  isNear?(place: string, other: string): boolean;
}

/**
 * A status a document's tab shows before its title, in place of its image.
 */
export interface IDocumentStatus {
  /**
   * The status's glyph, drawn at the tab's icon size, such as `error`. It
   * must not be blank.
   */
  readonly glyph: string;

  /**
   * What the status means, such as "Can't reach this page", which joins
   * the tab's accessible name after its title. It must not be blank.
   */
  readonly description: string;

  /**
   * The glyph's tone, {@link DocumentTone.Neutral} when left out; under
   * forced colours the glyph takes the tab's text colour.
   */
  readonly tone?: DocumentTone;
}

/**
 * A marker a document's tab shows, first in the accent colour unless its
 * tone and placement say otherwise.
 *
 * @example
 * An editor marks unsaved changes with an accent dot in the close button's
 * place:
 * ```ts
 * context.updateDocument("notes.note", id, {
 *   marker: { glyph: null, label: "Unsaved changes", placement: DocumentMarkerPlacement.Close }
 * });
 * ```
 */
export interface IDocumentMarker {
  /**
   * The marker's glyph, such as `subdirectory_arrow_right`, or `null` for a
   * filled dot. A glyph must not be blank.
   */
  readonly glyph: string | null;

  /**
   * The marker's tooltip, such as "Opened from Plans and pricing", which
   * joins the tab's accessible name after the status's description. It must
   * not be blank.
   */
  readonly label: string;

  /**
   * The marker's tone, {@link DocumentMarkerTone.Accent} when left out;
   * under forced colours the glyph or dot takes the tab's text colour.
   */
  readonly tone?: DocumentMarkerTone;

  /**
   * Where the marker sits, {@link DocumentMarkerPlacement.Start} when left
   * out.
   */
  readonly placement?: DocumentMarkerPlacement;
}

/**
 * A button a document's tab shows before its close button.
 *
 * @example
 * A tab whose page plays sound offers to mute it:
 * ```ts
 * context.updateDocument("player.page", id, {
 *   button: { glyph: "volume_up", label: "Mute tab", description: "playing sound", command: "player.toggleMute" }
 * });
 * ```
 */
export interface IDocumentButton {
  /**
   * The button's glyph, such as `volume_up`. It must not be blank.
   */
  readonly glyph: string;

  /**
   * What a press does, such as "Mute tab": the button's tooltip and its name
   * for a screen reader. It must not be blank.
   */
  readonly label: string;

  /**
   * What the button tells of the tab, such as "playing sound", which joins the
   * tab's accessible name. It must not be blank.
   */
  readonly description: string;

  /**
   * The command a press runs, with the tab's key as its `tab` argument, as a
   * row of the tab's menu does; the press doesn't select the tab. The keyboard
   * reaches the command by that menu, so give it a row there. It must not be
   * blank.
   */
  readonly command: string;
}

/**
 * What {@link IWindowPartContext.updateDocument} changes about an open
 * document; what is left out stays as it is.
 */
export interface IDocumentUpdate {
  /**
   * The new title, shown on the tab, in a dialog that shows the document,
   * and in the window row and the window's title while it is active.
   */
  readonly title?: string;

  /**
   * The new breadcrumb, as {@link IDocumentOptions.breadcrumb} describes
   * it; an empty list removes it.
   */
  readonly breadcrumb?: readonly string[];

  /**
   * The glyph shown before the new breadcrumb, as
   * {@link IDocumentOptions.breadcrumbIcon} describes it. It goes with a new
   * breadcrumb, and is refused without one; a new breadcrumb without it shows
   * no glyph.
   */
  readonly breadcrumbIcon?: string;

  /**
   * The new image, as {@link IDocumentOptions.image} describes it; null
   * removes it.
   */
  readonly image?: string | null;

  /**
   * The new glyph in the image's place, as
   * {@link IDocumentOptions.imageGlyph} describes it; null returns to the
   * default.
   */
  readonly imageGlyph?: string | null;

  /**
   * The new status, as {@link IDocumentOptions.status} describes it; null
   * removes it.
   */
  readonly status?: IDocumentStatus | null;

  /**
   * The new marker, as {@link IDocumentOptions.marker} describes it; null
   * removes it.
   */
  readonly marker?: IDocumentMarker | null;

  /**
   * The new button, as {@link IDocumentOptions.button} describes it; null
   * removes it.
   */
  readonly button?: IDocumentButton | null;

  /**
   * Whether the tab keeps the room for a button, as
   * {@link IDocumentOptions.buttonRoom} describes it.
   */
  readonly buttonRoom?: boolean;

  /**
   * The new tooltip, as {@link IDocumentOptions.tooltip} describes it; null
   * removes it.
   */
  readonly tooltip?: string | null;

  /**
   * Why the tab is dimmed, as {@link IDocumentOptions.dimmed} describes it;
   * null draws it as usual.
   */
  readonly dimmed?: string | null;

  /**
   * Ignored: a document tab no longer carries an underline. It goes at the
   * next minor version.
   *
   * @deprecated Leave it out.
   */
  readonly underline?: string | null;
}

/**
 * What a {@link ViewContribution} declares besides its title, icon, dock
 * and padding.
 */
export interface IViewOptions {
  /**
   * Whether the view opens as many tabs, one for each instance the part
   * opens with {@link IWindowPartContext.openView}, such as one for each
   * terminal; false when left out. A view with instances never opens in a
   * new layout, and a saved layout's instance tabs that the part does not
   * reopen before its activation ends close.
   */
  readonly hasInstances?: boolean;

  /**
   * A menu place, `<module id>.<name>`, whose rows show as icon buttons in
   * the tab row of every group that holds one of the view's tabs, before
   * the group's own buttons; a submenu row opens its place as a menu.
   * Every row's command gets `tabGroup`, the group's id, as an argument,
   * which {@link IViewInstanceOptions.tabGroup} takes back, and, while the
   * group's active tab is a document's, `document` and `instance`, that
   * document's name and instance. The place is a plain one, never a
   * toolbar; none when left out.
   */
  readonly tabRowPlace?: string;

  /**
   * Whether a person can rename the view's instance tabs in place, from
   * the tab menu's Rename, F2 on the focused tab or a double-click on the
   * tab; false when left out. Only a view with instances can be renamable.
   * The part hears each kept title through
   * {@link IWindowPartContext.onTabRenamed} and applies it with
   * {@link IWindowPartContext.updateView}.
   */
  readonly isRenamable?: boolean;

  /**
   * The group the view opens in on its default side in a new layout, a
   * whole number from 0, the default: groups go in number order, top to
   * bottom on the left and right sides and left to right at the bottom,
   * and share the side equally; a number no shown view uses leaves no
   * gap. A layout the person has, which is saved after any change, keeps
   * its groups until Reset the layout, which lays them out again. The app
   * can open the view on another side, in another group or at another
   * order with its product's `layout`, over what the view asks for.
   */
  readonly defaultGroup?: number;

  /**
   * The tab's place in its group's tab row in a new layout, a whole number
   * from 0, lowest first, compared across modules, so modules space their
   * numbers, such as 10, 20 and 30; each group shows its first tab. Views
   * without an order follow the ordered ones, in module order and then the
   * order they were registered in, as views with the same order do.
   */
  readonly defaultOrder?: number;

  /**
   * The width, in rem, the view would like the document area to have
   * while its tab is the active tab of the active document group, a finite
   * number greater than 0, such as 60 for a screen with wide tables; the
   * window's own 30 rem when left out. While it is in front, the side
   * docks give way to it as they do to the window's own width: each shrinks
   * to its minimum, the right one first, and then closes to its strip, the
   * right one first. A dock the person opens from its strip stays open, a
   * dock the person hid stays hidden, and the docks come back once a tab
   * without the width is in front or the window has room.
   */
  readonly preferredWidth?: number;
}

/**
 * What a {@link DocumentContribution} declares besides its component and
 * padding.
 */
export interface IDocumentContributionOptions {
  /**
   * A menu place, `<module id>.<name>`, whose rows show as icon buttons in
   * the tab row of every group that holds one of the document's tabs,
   * before the group's own buttons, as {@link IViewOptions.tabRowPlace}
   * does for a view, such as a browser's new tab; a submenu row opens its
   * place as a menu. Every row's command gets `tabGroup`, the group's id,
   * as an argument, and, while the group's active tab is a document's,
   * `document` and `instance`, that document's name and instance, such as
   * the page a new tab opens beside. The place is a plain one, never a
   * toolbar; none when left out.
   */
  readonly tabRowPlace?: string;

  /**
   * Whether a person can rename the document's tabs in place, from the tab
   * menu's Rename, F2 on the focused tab or a double-click on the tab;
   * false when left out, when a double-click keeps a preview tab open. The
   * part hears each kept title through
   * {@link IWindowPartContext.onTabRenamed} and applies it with
   * {@link IWindowPartContext.updateDocument}.
   */
  readonly isRenamable?: boolean;

  /**
   * Whether the document's tabs show a 0.5rem status dot for their work in
   * place of the spinner and the waiting hand, before the title where the
   * spinner stands: pulsing in the ok color while
   * {@link IWindowPartContext.markWorking} marks the tab working, and still
   * in the warning color while {@link IWindowPartContext.markWaiting} marks
   * it waiting; in the text color under forced colors, and still under
   * reduced motion. The tab's accessible name and busy mark stay as they
   * are; false when left out, when the tab keeps the spinner and the hand.
   */
  readonly showsWorkDot?: boolean;

  /**
   * Whether the document draws a row of its own at its top that takes the
   * place of the window's row while the person has the tabs at the side; the
   * row leaves `--nol-document-row-start` and `--nol-document-row-end` free
   * for the window's buttons. False when left out, when the document starts
   * below the window's row.
   */
  readonly drawsWindowRow?: boolean;

  /**
   * The width, in rem, the document would like the document area to have
   * while its tab is the active tab of the active document group, a finite
   * number greater than 0, such as 60 for a screen with wide tables; the
   * window's own 30 rem when left out. While it is in front, the side
   * docks give way to it as they do to the window's own width: each shrinks
   * to its minimum, the right one first, and then closes to its strip, the
   * right one first. A dock the person opens from its strip stays open, a
   * dock the person hid stays hidden, and the docks come back once a tab
   * without the width is in front or the window has room.
   */
  readonly preferredWidth?: number;

  /**
   * Called when the window first shows each document tab, including a restored
   * tab, with its instance or undefined for a document without one, or as the
   * page is made when the part asked for it with
   * {@link IWindowPartContext.prepareDocument}; that page shows without a wait
   * when the person goes there, and this isn't called again. Return
   * immediately for a ready page or return a promise for its initial data.
   * The new tab is selected at once. The window keeps the previous page for
   * up to one second while loading the component and waiting for the data.
   * A throw or rejection ends the data wait. Without a previous page the
   * window shows the component as soon as it loads.
   */
  readonly whenReady?: (instance: string | undefined) => void | Promise<void>;

  /**
   * Loads the component the empty document group shows while none of the
   * window's documents is open, in the place of a
   * {@link PlaceholderContribution}, such as "No tab is open" with a button
   * for a new one. A placeholder a part registers wins over it, and the first
   * document in the modules' order wins over a later one. The document's
   * {@link tabRowPlace} then shows in the empty group's tab row too. When it
   * fails to load, the window says that it can't show its content. The
   * component gets what the placeholder's does, and the focus the same way.
   */
  readonly loadWhenNone?: () => Promise<Type<unknown>>;
}

/**
 * How {@link IWindowPartContext.closeView} closes an instance.
 */
export interface IViewCloseOptions {
  /**
   * Whether the tab's place is kept for the instance's next
   * {@link IWindowPartContext.openView}, as while the part hides it for a
   * while; `false` for a close for good, such as after its process exits.
   * Kept when left out.
   */
  readonly keepPlace?: boolean;
}

/**
 * Where and how {@link IWindowPartContext.openView} opens an instance.
 */
export interface IViewInstanceOptions {
  /**
   * The glyph of the instance's tab; the view's icon when left out.
   */
  readonly icon?: string;

  /**
   * The id of the group to open the tab in, as a command from the view's
   * {@link IViewOptions.tabRowPlace} gets it in `tabGroup`. Left out, or
   * naming a group that is gone, an instance the part closed with
   * {@link IWindowPartContext.closeView} opens back where it was: in the
   * group it left while that group is on the same side, else in a group on
   * that side holding one of the view's tabs, else in that dock or among the
   * documents. Any other tab opens in the current group when it holds one of
   * the view's tabs, else in the first group that holds one, else in the
   * view's dock.
   */
  readonly tabGroup?: string;

  /**
   * The segments shown before the title in the window row while the
   * instance's tab is the active tab of the document area, such as a
   * terminal's working folder, outermost first; none when left out. In a
   * dock, the tab's breadcrumb is not shown. Segments are text and must not
   * be blank, as for {@link IDocumentOptions.breadcrumb}.
   */
  readonly breadcrumb?: readonly string[];

  /**
   * The glyph shown before the breadcrumb, as
   * {@link IDocumentOptions.breadcrumbIcon} describes it; none when left out.
   */
  readonly breadcrumbIcon?: string;

  /**
   * Whether opening the instance expands its dock when the dock is
   * collapsed to its strip; `true` when left out. With `false`, the
   * instance's tab comes to the front of its group, whether it was open or
   * is new, and a collapsed dock stays collapsed, so the person finds the
   * tab in front when they open the dock, such as a commit's details opened
   * as a person clicks through a history; a dock that has never held a
   * group starts collapsed to its strip, and one whose tabs were closed
   * keeps the state the person left it in. {@link IWindowPartContext.showView}
   * and the opens the person asks for still expand the dock.
   *
   * @example
   *   context.openView("git.commit", sha, subject, { revealDock: false });
   */
  readonly revealDock?: boolean;
}

/**
 * What {@link IWindowPartContext.updateView} changes about an open
 * instance; what is left out stays as it is.
 */
export interface IViewUpdate {
  /**
   * The tab's new title.
   */
  readonly title?: string;

  /**
   * The tab's new glyph.
   */
  readonly icon?: string;

  /**
   * The new breadcrumb, as {@link IViewInstanceOptions.breadcrumb} describes
   * it; an empty list removes it.
   */
  readonly breadcrumb?: readonly string[];

  /**
   * The glyph shown before the new breadcrumb, as
   * {@link IDocumentUpdate.breadcrumbIcon} describes it for a document.
   */
  readonly breadcrumbIcon?: string;
}

/**
 * What a status-bar item shows besides its text, and what it runs.
 */
export interface IStatusBarItemOptions {
  /**
   * The glyph shown before the text; none when left out.
   */
  readonly icon?: string;

  /**
   * The tooltip, which is also the item's accessible name; the text names
   * it when left out.
   */
  readonly tooltip?: string;

  /**
   * The command the item runs, `<module id>.<name>`, from its module or a
   * dependency; the item is a button only when it has one.
   */
  readonly command?: string;

  /**
   * The arguments the command runs with; null when left out.
   */
  readonly commandArguments?: JsonValue;

  /**
   * Whether the item is hidden; false when left out. A hidden item takes no
   * space in the status bar and needs no text, icon or tooltip.
   */
  readonly isHidden?: boolean;

  /**
   * The tone of its text and icon, {@link StatusBarItemTone.Neutral} when
   * left out; under forced colours it takes the system's text colour.
   */
  readonly tone?: StatusBarItemTone;
}

/**
 * What a top-bar action runs its command with, and whether it shows.
 */
export interface ITopBarActionOptions {
  /**
   * The arguments the command runs with; null when left out.
   */
  readonly commandArguments?: JsonValue;

  /**
   * Whether the action is hidden; false when left out.
   */
  readonly isHidden?: boolean;
}

/**
 * How long the grants {@link IWindowPartContext.grantFilesAsync} issues live.
 */
export interface IFileGrantOptions {
  /**
   * The grants' lifetime in milliseconds, from 1 to 600 000; ten minutes when
   * left out.
   */
  readonly lifetime?: number;
}

/**
 * How {@link IWindowPartContext.chooseFilesAsync} lets the person pick files
 * and how long their grants live.
 */
export interface IFileChoiceOptions extends IFileGrantOptions {
  /**
   * Whether the person may pick more than one file; one when left out.
   */
  readonly multiple?: boolean;
}

/**
 * Which files {@link IWindowPartContext.chooseFilePathAsync} lets the person
 * pick and where its chooser starts.
 */
export interface IFilePathChoiceOptions {
  /**
   * The file name extensions the person may pick, 1 to 32 of 1 to 16 letters
   * and digits each, without the dot, such as `exe`; any file when left out.
   */
  readonly extensions?: readonly string[];

  /**
   * The absolute path of the folder the chooser starts in, absolute on the
   * window's platform and without control characters; where the system
   * starts it when left out.
   */
  readonly folder?: string;
}

/**
 * Where {@link IWindowPartContext.chooseFolderAsync} starts its chooser.
 */
export interface IFolderChoiceOptions {
  /**
   * The absolute path of the folder the chooser starts in, absolute on the
   * window's platform and without control characters, such as the folder the
   * part shows; where the system starts it when left out, or when no such
   * folder exists.
   */
  readonly folder?: string;
}

/**
 * A file granted to the module's runtime part: what the window part may know
 * of it, never its path.
 */
export declare class IssuedFileGrant {
  /**
   * The grant, 32 lowercase hexadecimal digits, which the runtime part
   * redeems once with `context.files.redeemAsync`.
   */
  public readonly grant: string;

  /**
   * The file's name as the person sees it.
   */
  public readonly name: string;

  /**
   * The file's media type, `application/octet-stream` when it is not known.
   */
  public readonly mediaType: string;

  /**
   * The file's size in bytes when it was granted.
   */
  public readonly size: number;

  /**
   * Creates the granted file, as a test of a window part might.
   *
   * @param grant The grant.
   * @param name The file's name.
   * @param mediaType The file's media type.
   * @param size The file's size in bytes.
   * @example
   * ```ts
   * import { IssuedFileGrant } from "@noldova/desktop.window";
   *
   * export const report: IssuedFileGrant = new IssuedFileGrant("8c1f0a3e9b2d4c6f8e0a1b3c5d7e9f21", "report.pdf", "application/pdf", 1204);
   * ```
   */
  public constructor(grant: string, name: string, mediaType: string, size: number);
}

/**
 * What a request for files answers: the granted files, and why each other
 * file was not granted.
 */
export declare class IssuedFileGrants {
  /**
   * No file granted or refused, as a cancelled chooser answers.
   */
  public static readonly none: IssuedFileGrants;

  /**
   * The granted files, in the order they were picked or offered.
   */
  public readonly files: readonly IssuedFileGrant[];

  /**
   * One sentence for each file not granted, naming it and why, to show the
   * person.
   */
  public readonly refused: readonly string[];

  /**
   * Creates the answer, as a test of a window part might.
   *
   * @param files The granted files.
   * @param refused Why each other file was not granted.
   * @example
   * ```ts
   * import { IssuedFileGrant, IssuedFileGrants } from "@noldova/desktop.window";
   *
   * export const chosen: IssuedFileGrants = new IssuedFileGrants([new IssuedFileGrant("8c1f0a3e9b2d4c6f8e0a1b3c5d7e9f21", "report.pdf", "application/pdf", 1204)], []);
   * ```
   */
  public constructor(files: readonly IssuedFileGrant[], refused: readonly string[]);
}

/**
 * Which view or document {@link IWindowPartContext.showInDialogAsync} shows,
 * and the dialog's title.
 */
export interface IViewDialogOptions {
  /**
   * The instance of a document, as {@link IWindowPartContext.openDocument}
   * names it; left out for a view.
   */
  readonly instance?: string;

  /**
   * The dialog's title; the view's or document's own title when left out.
   */
  readonly title?: string;
}

/**
 * How a web view's search reads its text.
 */
export interface IWebViewFindOptions {
  /**
   * Whether capitals and small letters differ; by default they don't.
   */
  readonly matchCase?: boolean;
}

/**
 * What a navigation of {@link IWebViewHandle.navigateAsync} is.
 */
export interface IWebViewNavigateOptions {
  /**
   * Whether this is the navigation a module makes by itself to fill a view it
   * just opened, such as with a browser tab's saved address. It restores the
   * session kept under the view's {@link IWebViewOpenOptions.sessionKey}
   * instead of loading the address, which loads when there is nothing to
   * restore. Once the view restored its session or started any navigation, it
   * changes nothing and answers `Started`. Leave it out for an address a
   * person or an agent asks for; `false` by default.
   */
  readonly isOpening?: boolean;

  /**
   * Whether the person asked for this address, by typing or choosing it or
   * pressing a link that opens it here, so that a file it leads to, through
   * redirects too, counts as pressed for: one file, until the view goes
   * elsewhere. After an agent controlled the view, what the person allowed the
   * site counts again only from such an address on, unless
   * {@link IWebViewNavigateOptions.keepsAsking} is set. Never set it for an
   * address that a page, a script or an agent chose; `false` by default.
   */
  readonly countsAsPress?: boolean;

  /**
   * Whether the view counts as one an agent has controlled, also when none did:
   * what the person allowed the site doesn't count in it until they ask for an
   * address themselves. Set it when the view takes over from one an agent
   * controlled, such as for a tab restored after a restart or opened from that
   * view's page, and for a link pressed in such a page. It wins over
   * {@link IWebViewNavigateOptions.countsAsPress}, which then counts for a file
   * only; `false` by default.
   */
  readonly keepsAsking?: boolean;

  /**
   * Whether this address was typed, chosen from bookmarks or history, or received through openBrowserLink, so that a file
   * handed to the browser may open. It counts only in the module that makes the app a web browser, in an app
   * without a permissions module, and in a view open to public pages; web addresses open there without it. For openBrowserLink also set
   * keepsAsking and leave countsAsPress off.
   * Never set it for a link in a page or a tab's restored address; for an address a page chose, set
   * {@link IWebViewNavigateOptions.pageOrigin} instead. Defaults to false.
   */
  readonly opensLocal?: boolean;

  /**
   * The origin of the page that chose this address, as the event of its new-window request names it, or null when it names
   * none. Set it for every address a page chose and the module opens in another view, such as a new tab. A server on this
   * computer or its network then gets the request as one that another site sent, without the cookies it keeps for its own
   * pages. Leave it out when no page chose the address.
   */
  readonly pageOrigin?: string | null;

  /**
   * What the page sent with the new-window request, as its event's `form` names it: a form, a user name and password in the
   * address, or both. The view then sends them to the address instead of only opening it. It counts once, together with {@link IWebViewNavigateOptions.pageOrigin}, for exactly the event's address
   * and in a view of the same module and profile, while the view that asked is open. Without it, or when it no longer counts, the address opens
   * without them.
   */
  readonly form?: string;

  /**
   * Whether the person typed this address into the module's address field, or chose it among the field's suggestions, together
   * with {@link IWebViewNavigateOptions.countsAsPress}. An empty view in the selected tab, which its module hides until there is a
   * page, then starts anew for a site whose sound may start by itself. It counts for nothing in another tab, with
   * {@link IWebViewNavigateOptions.keepsAsking}, {@link IWebViewNavigateOptions.pageOrigin} or
   * {@link IWebViewNavigateOptions.isOpening}, or while an agent controls the view or asks to. Never set it for a link or a
   * restored address; `false` by default.
   */
  readonly isTyped?: boolean;
  /**
   * The new window event's record of a pressed link. Pass it once with the event's exact address and page origin
   * on the new tab's first navigation. Do not save it with the tab or pass it again on a retry.
   */
  readonly linkPress?: string;
}

/**
 * The link the person points at in a web view's page, or reached with the
 * keyboard.
 */
export interface IWebViewLink {
  /**
   * The link's address as the page has it, such as `https://example.com/a` or
   * `mailto:`; the middle of one longer than 4,096 characters is an ellipsis.
   */
  readonly address: string;

  /**
   * Where the person's mouse was last in the view, also for a link reached
   * with the keyboard; null when it hasn't been in the page or its place
   * isn't known.
   */
  readonly pointer: IWebViewPoint | null;
}

/**
 * A place in a web view, in CSS pixels of the window whatever the page's zoom.
 */
export interface IWebViewPoint {
  /**
   * The distance from the view's left edge.
   */
  readonly x: number;

  /**
   * The distance from the view's top edge.
   */
  readonly y: number;
}

/**
 * A saved web page chosen in the system dialog.
 */
export interface IBrowserFile {
  /**
   * The display address containing only the file name.
   */
  readonly address: string;

  /**
   * The new tab instance supplied by the main process for this choice.
   */
  readonly instance: string;
}

/**
 * The result of a search in a web view's page.
 */
export interface IWebViewFound {
  /**
   * How many matches the page holds.
   */
  readonly matches: number;

  /**
   * The 1-based match the search marks, 0 when there is none.
   */
  readonly active: number;

  /**
   * Whether the engine didn't finish the search within its limit; the
   * counts are then 0, and the person should be told the search timed out
   * rather than that nothing matched.
   */
  readonly isTimedOut: boolean;

  /**
   * Whether a navigation of the page, a crash or a newer search ended the
   * search before the engine finished it; the counts are then 0, and the
   * person should be told the search stopped rather than that nothing
   * matched.
   */
  readonly isEnded: boolean;
}

/**
 * One web view a window part opened for one of its panes. The main process
 * holds the view's page; the window draws it in a `<webview>` element the part
 * mounts in its own element, and the part shows and drives it through the
 * handle, while its runtime part reaches it by its id. The element is part of
 * the window's page, so the part's menus, and Noldova Desktop's own menus,
 * dialogs, cards and notifications, lie over it like over any other element. To
 * draw over the live page, the part opens the view's layer with
 * {@link IWebViewHandle.openLayerAsync}. The view closes with its pane, and
 * when the part deactivates.
 */
export interface IWebViewHandle {
  /**
   * The view's id, which no other view has while the app runs; the runtime
   * part's controls and relay name the view by it.
   */
  readonly id: string;

  /**
   * The view or document the view shows in.
   */
  readonly pane: WebViewPane;

  /**
   * The key of the module's profile the view holds its cookies, storage and
   * cache in.
   */
  readonly profileKey: string;

  /**
   * The CSS anchor name of the view's own box, for `position-anchor`: an
   * element of the part's own that is placed by it, such as a popover, stays
   * at the page's edge also while Noldova Desktop shows a line of its own
   * above the page.
   */
  readonly anchorName: string;

  /**
   * Whether the view is closed: by {@link IWebViewHandle.close}, its pane
   * closing, the part deactivating, the main process ending it, or
   * {@link IWebViewHandle.sleepAsync} once the view sleeps.
   */
  readonly isClosed: boolean;

  /**
   * Whether the view's page is full screen, after the person asked for it in
   * the page, such as with a video's own button. The page then covers the
   * whole window, the part's own content and Noldova Desktop's included, and
   * the window fills the display. A `FullScreen` event reports each change.
   */
  readonly isFullScreen: boolean;

  /**
   * Whether the view's developer tools are open; a `DeveloperTools` event says
   * when that changes.
   */
  readonly hasDeveloperTools: boolean;

  /**
   * Where the view's developer tools stand, or null while they are closed. A
   * `DeveloperTools` event says when that changes, also when the person chose
   * another place in the tools' own menu.
   */
  readonly developerToolsDock?: WebViewToolsDock | null;

  /**
   * Puts the view in the part's element, which it fills: the window's element
   * for the view takes the host's whole padding box and follows its size,
   * since the page lays it out, so the host is positioned, such as with
   * `position: relative`, and the views mounted in one host lie over each
   * other. Mounting it in another element moves it there, and
   * mounting it in the same element again does nothing. The page loads once
   * the view is first mounted; a view never mounted keeps no page. A view
   * whose page hasn't started after 15 seconds in the window, in which the app
   * could run, is closed: it gets its `Closed` event, and its waiting
   * navigations fail.
   *
   * @param host The part's positioned element the view fills.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function place(view: IWebViewHandle, host: HTMLElement): void {
   *   view.mount(host);
   *   view.show();
   * }
   * ```
   */
  mount(host: HTMLElement): void;

  /**
   * Shows the view, and hides the pane's other views; the view still stays
   * hidden while its pane is hidden. A hidden view keeps its place and its
   * page, and takes no clicks.
   *
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function select(view: IWebViewHandle): void {
   *   view.show();
   * }
   * ```
   */
  show(): void;

  /**
   * Hides the view at once. A view on a tab the person leaves needs no call: it goes with its tab, in the frame that draws the next tab, and
   * stays while that tab's content first loads, for up to a second, so no frame shows neither tab.
   *
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function park(view: IWebViewHandle): void {
   *   view.hide();
   * }
   * ```
   */
  hide(): void;

  /**
   * Shows the part's component over the live view: the page keeps drawing and taking every click, key and scroll, and the layer's
   * elements are the window's markup, which the page can't read, style or reach. The component is created with the part's
   * {@link WindowPartTokens} and lies in the window's page, above the view's element, so it takes the window's style sheets, theme,
   * mode and forced colours.
   *
   * The component's host lies exactly over the page, below a line Desktop shows above it, and its coordinates are CSS pixels from the
   * page's top-left corner, so a box read from the page through the runtime part's relay is multiplied by the view's zoom. The layer
   * takes no pointer, so clicks reach the page; it is clipped at the page's edges, and shows and hides with the view. A view has one
   * layer at a time: opening another closes the first. The layer closes with the view, its pane and the part.
   *
   * @param load Loads the layer's component.
   * @returns The layer.
   * @throws Error asynchronously, rejecting the promise, with what `load` rejects with, with what the component throws as it is
   * created, or with the closed error when the view closes while the component loads; no layer is left open.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export async function markAsync(view: IWebViewHandle): Promise<() => void> {
   *   const layer = await view.openLayerAsync(() => import("./mark.component.js").then(t => t.MarkComponent));
   *   layer.componentRef.setInput("box", { x: 120, y: 80, width: 200, height: 40 });
   *   return () => layer.close();
   * }
   * ```
   */
  openLayerAsync<T>(load: () => Promise<Type<T>>): Promise<IWebViewLayer<T>>;

  /**
   * Loads an address in the view, after the origin check on the origins its
   * runtime part allowed. Without options the address loads, also when the
   * view restored a kept session before, unless an address asked for after it
   * has loaded first: the earlier one then loads nothing and answers
   * `Started`. Only an opening navigation restores a session.
   *
   * While the app runs without the engine's sandbox, a navigation to a site
   * loads nothing, and Noldova Desktop shows a notice over the view. It answers
   * once the view goes to `about:blank` or closes.
   *
   * @param url The address.
   * @param options What the navigation is; left out, one to an address that was asked for.
   * @returns A promise of `Started`, or `Refused` with the origin the check
   * refused; it rejects once the view is closed.
   * @example
   * ```ts
   * import { WebViewNavigationKind } from "@noldova/desktop.protocol";
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export async function openHome(view: IWebViewHandle): Promise<boolean> {
   *   return (await view.navigateAsync("https://example.com/")).kind === WebViewNavigationKind.Started;
   * }
   * ```
   */
  navigateAsync(url: string, options?: IWebViewNavigateOptions): Promise<WebViewNavigation>;

  /**
   * Goes back in the view's history.
   *
   * @returns A promise of `Started`, `Refused` with the origin, or `NoHistory`;
   * it rejects once the view is closed.
   * @example
   * ```ts
   * import type { WebViewNavigation } from "@noldova/desktop.protocol";
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function back(view: IWebViewHandle): Promise<WebViewNavigation> {
   *   return view.goBackAsync();
   * }
   * ```
   */
  goBackAsync(): Promise<WebViewNavigation>;

  /**
   * Goes forward in the view's history.
   *
   * @returns A promise of `Started`, `Refused` with the origin, or `NoHistory`;
   * it rejects once the view is closed.
   * @example
   * ```ts
   * import type { WebViewNavigation } from "@noldova/desktop.protocol";
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function forward(view: IWebViewHandle): Promise<WebViewNavigation> {
   *   return view.goForwardAsync();
   * }
   * ```
   */
  goForwardAsync(): Promise<WebViewNavigation>;

  /**
   * Loads the view's page again, after the origin check.
   *
   * A page that came from a sent form loads only after the person agreed to
   * send the form's data again; the answer is `Started` while they are asked.
   *
   * @returns A promise of `Started`, or `Refused` with the origin; it rejects
   * once the view is closed.
   * @example
   * ```ts
   * import type { WebViewNavigation } from "@noldova/desktop.protocol";
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function reload(view: IWebViewHandle): Promise<WebViewNavigation> {
   *   return view.reloadAsync();
   * }
   * ```
   */
  reloadAsync(): Promise<WebViewNavigation>;

  /**
   * Asks the person to choose a saved page in the system file dialog in a browser app.
   * Only the main process handles the path. Open the result as a new browser link
   * with the returned instance. A copy or a recently closed tab needs a new choice.
   *
   * @returns The display address and new tab instance, or `null` on cancellation or refusal.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export async function choose(view: IWebViewHandle, open: (address: string, instance: string) => void): Promise<void> {
   *   const file = await view.chooseBrowserFileAsync?.();
   *   if (file)
   *     open(file.address, file.instance);
   * }
   * ```
   */
  chooseBrowserFileAsync?(): Promise<IBrowserFile | null>;

  /**
   * Stops the view's loading, also of an address whose name is still looked up.
   *
   * @returns A promise of `Started`; it rejects once the view is closed.
   * @example
   * ```ts
   * import type { WebViewNavigation } from "@noldova/desktop.protocol";
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function stop(view: IWebViewHandle): Promise<WebViewNavigation> {
   *   return view.stopAsync();
   * }
   * ```
   */
  stopAsync(): Promise<WebViewNavigation>;

  /**
   * Makes the view's page leave full screen, which puts the window back as it
   * was at once, whether or not the page still answers; a page that isn't full
   * screen stays as it is. The page also leaves when the person presses
   * Escape, and when the view hides, closes or loads another page.
   *
   * @returns A promise that settles once the window is back; it rejects once
   * the view is closed.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export async function showBarAsync(view: IWebViewHandle): Promise<void> {
   *   if (view.isFullScreen)
   *     await view.leaveFullScreenAsync();
   * }
   * ```
   */
  leaveFullScreenAsync(): Promise<void>;

  /**
   * Changes what the host does with the files the view's page downloads, from
   * the next one on. {@link WebViewDownloads.Refuse} also cancels one that waits
   * for the person; those that run go on. Where the runtime part decides too,
   * the stricter of the two holds.
   *
   * @param choice What the host does with them.
   * @returns A promise that settles once it holds; it rejects once the view is
   * closed.
   * @example
   * ```ts
   * import { WebViewDownloads } from "@noldova/desktop.protocol";
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function askWhereToSaveAsync(view: IWebViewHandle): Promise<void> {
   *   return view.setDownloadsAsync(WebViewDownloads.Ask);
   * }
   * ```
   */
  setDownloadsAsync(choice: WebViewDownloads): Promise<void>;

  /**
   * Answers a `PermissionRequested` event with what the person chose. The page
   * waits until then.
   *
   * @param question The event's `id`.
   * @param answer What the person chose.
   * @returns A promise of whether the question still waited; it no longer does
   * once it is answered, after its `PermissionSettled` event, or once the view
   * is closed.
   * @example
   * ```ts
   * import { WebViewPermissionAnswer } from "@noldova/desktop.protocol";
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function allowOnceAsync(view: IWebViewHandle, question: string): Promise<boolean> {
   *   return view.answerPermissionAsync(question, WebViewPermissionAnswer.AllowOnce);
   * }
   * ```
   */
  answerPermissionAsync(question: string, answer: WebViewPermissionAnswer): Promise<boolean>;

  /**
   * Answers an `AppLinkRequested` event with what the person chose. The app
   * opens this once, and only when the system still opens the link with the app
   * the question named; otherwise a new `AppLinkRequested` event asks for the
   * other one. Nothing is kept, so the next link asks again.
   *
   * Give `true` only for the person's own press on this question's button, from
   * its start to its release: draw a new button for each `id`, and don't count
   * the repeats of a held key.
   *
   * The app always gives it; it is optional only so that a type written before
   * it, such as a test's stand-in, still implements this interface.
   *
   * @param question The event's `id`.
   * @param isOpened Whether the person opens the app.
   * @returns A promise of whether the question still waited; it no longer does
   * once it is answered, after its `AppLinkSettled` event, or once the view is
   * closed.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export async function openAppAsync(view: IWebViewHandle, question: string): Promise<boolean> {
   *   return await view.answerAppLinkAsync?.(question, true) ?? false;
   * }
   * ```
   */
  answerAppLinkAsync?(question: string, isOpened: boolean): Promise<boolean>;

  /**
   * Mutes the view, or lets it be heard again, as the person chose. The mute
   * holds for every page the view shows until it is taken back, and silences
   * the view's pop-ups too. Letting it be heard again brings back only what
   * the app lets a page play by its own rules. A `SoundChanged` event follows
   * each change; {@link IWebViewOpenOptions.startsMuted} opens a view muted.
   *
   * The app always gives it; it is optional only so that a type written before
   * it, such as a test's stand-in, still implements this interface.
   *
   * @param isMuted Whether the view is muted.
   * @returns A promise of whether the view was still open.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export async function muteAsync(view: IWebViewHandle): Promise<boolean> {
   *   return await view.setMutedAsync?.(true) ?? false;
   * }
   * ```
   */
  setMutedAsync?(isMuted: boolean): Promise<boolean>;

  /**
   * Opens a page the person chose to open though its site's certificate isn't
   * trusted, in an app without agents. The choice holds for this site, its port
   * and this certificate, in every view of the module's profile, until the app
   * ends or the profile's permissions are cleared; another certificate raises
   * a `LoadFailed` event anew. Tell the person first that the connection isn't
   * private, so others may read and change what they send and see, and why, and
   * name the site, with its port when it isn't the default one. Call it only
   * for the person's own press on a button that says so.
   *
   * The app always gives it; it is optional only so that a type written before
   * it, such as a test's stand-in, still implements this interface.
   *
   * @param question The `id` of the `LoadFailed` event.
   * @returns A promise of whether the view still showed that failure and now
   * loads the page again.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export async function openAnywayAsync(view: IWebViewHandle, question: string): Promise<boolean> {
   *   return await view.openUntrustedAsync?.(question) ?? false;
   * }
   * ```
   */
  openUntrustedAsync?(question: string): Promise<boolean>;

  /**
   * Answers a `SignInRequested` event with the name and password the person
   * typed, or with `null` for the name when they cancel, and the request goes
   * on without them. If the name or password is rejected, you may receive
   * another `SignInRequested` event with `isRetry` set to `true`.
   *
   * Desktop hands them to the engine alone and keeps them nowhere. The engine
   * may use accepted ones again in the module's profile; clearing the profile's
   * `SiteData` clears the engine's store of them too. Keep them nowhere else,
   * and never log them.
   *
   * The app always gives it; it is optional only so that a type written before
   * it, such as a test's stand-in, still implements this interface.
   *
   * @param question The event's `id`.
   * @param name The name, or `null` to cancel.
   * @param password The password; `null` counts as an empty one.
   * @returns A promise of whether the question still waited; it no longer does
   * once it is answered, after its `SignInSettled` event, or once the view is
   * closed.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export async function cancelSignInAsync(view: IWebViewHandle, question: string): Promise<boolean> {
   *   return await view.answerSignInAsync?.(question, null, null) ?? false;
   * }
   * ```
   */
  answerSignInAsync?(question: string, name: string | null, password: string | null): Promise<boolean>;

  /**
   * Answers a `SecurityKeyRequested` event: with `null` when the person
   * cancels, which tells the page at once, or with the account the person
   * picked from the event's `accounts`.
   *
   * @param request The event's `id`.
   * @param account The picked account's `id`, or `null` to cancel.
   * @returns A promise of whether the request took the answer; it doesn't
   * once it has ended, after its `SecurityKeySettled` event, for an account it
   * didn't offer, or once the view is closed.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function cancelAsync(view: IWebViewHandle, request: string): Promise<boolean> {
   *   return view.answerSecurityKeyAsync(request, null);
   * }
   * ```
   */
  answerSecurityKeyAsync(request: string, account: string | null): Promise<boolean>;

  /**
   * Reads the view's zoom, which it keeps across its navigations and shares
   * with no other view; every view starts at 1.
   *
   * @returns A promise of the view's zoom as a factor, 1 for 100%; it rejects
   * once the view is closed.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function readZoom(view: IWebViewHandle): Promise<number> {
   *   return view.getZoomAsync();
   * }
   * ```
   */
  getZoomAsync(): Promise<number>;

  /**
   * Sets the view's zoom, held between 0.25 and 5, and reports it in a `Zoom`
   * event when it changes; `setZoomAsync(1)` resets it. Setting it to 1, or to the usual
   * zoom given with `setZoomsAsync`, also takes a page that two fingers magnified back to its normal size.
   *
   * @param factor The zoom as a factor above 0, 1 for 100%.
   *
   * @returns A promise of the zoom the view took; it rejects with an
   * `ArgumentException` for a factor that isn't finite and above 0, and once the
   * view is closed.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function resetZoom(view: IWebViewHandle): Promise<number> {
   *   return view.setZoomAsync(1);
   * }
   * ```
   */
  setZoomAsync(factor: number): Promise<number>;

  /**
   * Gives the view the zoom its pages open at, and that of each host that has its own, in place of those it had. The page it shows keeps its
   * zoom. Given before the view's first page, that page opens at its zoom.
   *
   * With `hosts`, a page of another host than the last one's opens at its host's zoom from its first frame, and the `Zoom` event of that change has
   * `bySite`; a page of the same host keeps the view's zoom. Without them, the view keeps one zoom across its navigations. The person's reset keys go
   * to the usual zoom, 100% for a view without zooms.
   *
   * @param zooms The zooms.
   *
   * @returns A promise that settles once the view follows them; it rejects once the view is closed.
   * @example
   * ```ts
   * import { WebViewZooms } from "@noldova/desktop.protocol";
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function followSites(view: IWebViewHandle): Promise<void> {
   *   return view.setZoomsAsync(new WebViewZooms(1, new Map([["docs.example.com", 1.25]])));
   * }
   * ```
   */
  setZoomsAsync(zooms: WebViewZooms): Promise<void>;

  /**
   * Zooms the view in to the next of the browser steps, from 25% to 500%, as
   * the person's Ctrl or Cmd with plus does in the view.
   *
   * @returns A promise of the view's zoom as a factor, 1 for 100%; it rejects
   * once the view is closed.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function zoomIn(view: IWebViewHandle): Promise<number> {
   *   return view.zoomInAsync();
   * }
   * ```
   */
  zoomInAsync(): Promise<number>;

  /**
   * Zooms the view out to the previous of the browser steps, as the person's
   * Ctrl or Cmd with minus does in the view.
   *
   * @returns A promise of the view's zoom as a factor, 1 for 100%; it rejects
   * once the view is closed.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function zoomOut(view: IWebViewHandle): Promise<number> {
   *   return view.zoomOutAsync();
   * }
   * ```
   */
  zoomOutAsync(): Promise<number>;

  /**
   * Searches the view's page for the text, ending any running search, and
   * marks the first match; an empty text only ends the running search and
   * resolves no matches. A navigation or a crash ends the search too, and a search
   * the engine hasn't finished within 10 seconds resolves no matches.
   *
   * @param text The text to find.
   * @param options `matchCase` to tell capitals apart; by default it doesn't.
   *
   * @returns A promise of the number of matches and the 1-based active one, 0
   * when none; it rejects once the view is closed.
   * @example
   * ```ts
   * import type { IWebViewFound, IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function find(view: IWebViewHandle): Promise<IWebViewFound> {
   *   return view.findAsync("plan");
   * }
   * ```
   */
  findAsync(text: string, options?: IWebViewFindOptions): Promise<IWebViewFound>;

  /**
   * Moves the running search to its next match, wrapping at the end; without a
   * running search it resolves no matches.
   *
   * @returns A promise of the number of matches and the 1-based active one, 0
   * when none; it rejects once the view is closed.
   * @example
   * ```ts
   * import type { IWebViewFound, IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function next(view: IWebViewHandle): Promise<IWebViewFound> {
   *   return view.findNextAsync();
   * }
   * ```
   */
  findNextAsync(): Promise<IWebViewFound>;

  /**
   * Moves the running search to its previous match, wrapping at the start;
   * without a running search it resolves no matches.
   *
   * @returns A promise of the number of matches and the 1-based active one, 0
   * when none; it rejects once the view is closed.
   * @example
   * ```ts
   * import type { IWebViewFound, IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function previous(view: IWebViewHandle): Promise<IWebViewFound> {
   *   return view.findPreviousAsync();
   * }
   * ```
   */
  findPreviousAsync(): Promise<IWebViewFound>;

  /**
   * Ends the running search and clears its highlights; nothing happens without
   * one, or once the view is closed.
   *
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function closeFindBar(view: IWebViewHandle): void {
   *   view.endFind();
   * }
   * ```
   */
  endFind(): void;

  /**
   * Opens the developer tools of the view's page, or gives them the focus:
   * in the view at the bottom, left or right of the page, or in a window of
   * their own. They open where the person had them last, at the bottom the
   * first time. In the view they take room from the page, inside the element
   * the view is mounted in, and the person drags their edge. The person sees
   * them, never the runtime part or an agent, and a view opened without
   * {@link IWebViewOpenOptions.developerTools} has none.
   *
   * @param dock Where they open, or move to when they are open, which is
   * remembered for every view; the last place when left out.
   * @returns A promise of whether the tools show: false for a view without
   * them, one with no page yet or a closed one.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export async function toggleTools(view: IWebViewHandle): Promise<void> {
   *   if (view.hasDeveloperTools)
   *     await view.closeDeveloperToolsAsync();
   *   else
   *     await view.openDeveloperToolsAsync();
   * }
   * ```
   */
  openDeveloperToolsAsync(dock?: WebViewToolsDock): Promise<boolean>;

  /**
   * Closes the view's developer tools; nothing happens without them, or once
   * the view is closed.
   *
   * @returns A promise that settles once they are closed.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function closeTools(view: IWebViewHandle): Promise<void> {
   *   return view.closeDeveloperToolsAsync();
   * }
   * ```
   */
  closeDeveloperToolsAsync(): Promise<void>;

  /**
   * Reports the view's events: its state, failed loads, refused navigations
   * and requests, a crash, a cleared profile, the person's declared keys, each
   * zoom change, each search's result, each change of the page's icon as a
   * `Favicon` event whose `image` is a `data:image/png` URL or null, each
   * opening and closing of its developer tools, and `Closed` when the main
   * process ends it. No event comes after the part closes the view itself.
   *
   * @param listener Receives each event.
   * @returns The release.
   * @example
   * ```ts
   * import { WebViewEventKind } from "@noldova/desktop.protocol";
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function followTitle(view: IWebViewHandle, show: (title: string) => void): () => void {
   *   return view.subscribe(t => {
   *     if (t.kind === WebViewEventKind.State)
   *       show(String(t.details["title"]));
   *   });
   * }
   * ```
   */
  subscribe(listener: (event: WebViewEvent) => void): () => void;

  /**
   * Waits for the person's next click or Escape in the view's page, such as to
   * close a list the part has open over or beside the view while the page keeps
   * the focus. The page gets the click, but not the Escape. The wait ends with
   * the first of them, or once the view shows another document, so each later
   * Escape is the page's again; it also ends once the view closes, without a
   * call. Escape first leaves a page's full screen, and a click or key the
   * runtime part sends to the page counts for neither.
   *
   * @param listener Is called at most once, with what ended the wait.
   * @returns The release, for when the part closes its list itself.
   * @example
   * ```ts
   * import { type IWebViewHandle, WebViewDismissal } from "@noldova/desktop.window";
   *
   * export function closeWithPage(view: IWebViewHandle, close: () => void): () => void {
   *   return view.watchDismissal(t => {
   *     if (t !== WebViewDismissal.Navigation)
   *       close();
   *   });
   * }
   * ```
   */
  watchDismissal(listener: (reason: WebViewDismissal) => void): () => void;

  /**
   * Tells the link the person points at in the view's page, or reached with
   * the keyboard, also in the page's frames, and null once there is none, such
   * as after the mouse left the link or the page went away. It tells the link
   * again as the mouse moves over it, so what shows the address can keep out of
   * the mouse's way. Only the newest comes, at most once a frame. A link that comes under the
   * mouse or gets the focus through the runtime part's calls doesn't count
   * until the person presses something in the page. The window
   * hears nothing of links while no listener waits, and keeps no address.
   *
   * The address is the page's own text: show it as text, never load it. One
   * longer than 4,096 characters has its middle replaced by an ellipsis.
   *
   * @param listener Receives each link, or null.
   * @returns The release; closing the view releases the listener too.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function showLinks(view: IWebViewHandle, label: HTMLElement): () => void {
   *   return view.watchLink(t => {
   *     label.textContent = t?.address ?? "";
   *   });
   * }
   * ```
   */
  watchLink(listener: (link: IWebViewLink | null) => void): () => void;

  /**
   * Ends the page of a view that isn't in use, to give back its memory, and
   * keeps the view's session. Once it sleeps, the view is closed, as after
   * `Closed`; opening it again with the same `sessionKey` brings back its page
   * with its Back and Forward entries and its scroll position. Where the
   * system protects no secrets, the session stays in memory until the app
   * quits. A view stays awake while it shows, plays sound, sends something,
   * holds typed text or waits for the person; the page is then left as it was,
   * apart from its `beforeunload`, which ran when the answer is
   * `RefusesToClose`.
   *
   * @returns Whether the view sleeps, or why it stays awake.
   * @throws {WebViewClosedException} When the view is closed, also when it
   * closes meanwhile.
   * @example
   * ```ts
   * import { WebViewSleepAnswer } from "@noldova/desktop.protocol";
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export async function freeAsync(view: IWebViewHandle): Promise<boolean> {
   *   return await view.sleepAsync() === WebViewSleepAnswer.Asleep;
   * }
   * ```
   */
  sleepAsync(): Promise<WebViewSleepAnswer>;

  /**
   * Finds what speaks against putting the view to sleep, and changes nothing,
   * such as to show a menu row as unavailable. The page isn't asked whether it
   * lets itself be closed, so {@link IWebViewHandle.sleepAsync} may still
   * answer `RefusesToClose` afterwards, or a reason that came up meanwhile.
   *
   * @returns The first reason found, or null when nothing speaks against it.
   * @throws {WebViewClosedException} When the view is closed, also when it
   * closes meanwhile.
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export async function maySleepAsync(view: IWebViewHandle): Promise<boolean> {
   *   return await view.findAwakeReasonAsync() === null;
   * }
   * ```
   */
  findAwakeReasonAsync(): Promise<WebViewSleepAnswer | null>;

  /**
   * Ends the view and its pending calls; nothing happens once it is closed.
   *
   * @example
   * ```ts
   * import type { IWebViewHandle } from "@noldova/desktop.window";
   *
   * export function finish(view: IWebViewHandle): void {
   *   view.close();
   * }
   * ```
   */
  close(): void;
}

/**
 * How {@link IWindowPartContext.openLinkAsync} opens a link.
 */
export interface ILinkOpenOptions {
  /**
   * How the person opened the link, which the in-app browser places the link
   * by; a plain click when left out.
   */
  readonly gesture?: LinkGesture;

  /**
   * Where the link opens, which the in-app browser is then not asked; left
   * out, the in-app browser places it by its gesture. It applies only to an
   * http or https link while a part is the in-app browser.
   */
  readonly place?: LinkPlace;
}

/**
 * The in-app browser a window part registers with
 * {@link IWindowPartContext.registerInAppBrowser}, which opens the http and
 * https links every module opens, wherever its own settings place them.
 */
export interface IInAppBrowser {
  /**
   * Where a link opens, by how the person opened it. Noldova Desktop Sample
   * asks only for an http or https link whose part gave no place, and opens
   * the link in the system's browser when this throws.
   *
   * @param url The link, an http or https address.
   * @param gesture How the person opened it.
   * @returns Where it opens.
   */
  placeFor(url: string, gesture: LinkGesture): LinkPlace;

  /**
   * Opens a link the browser placed in the app, or one the person or a part
   * chose to open there. When the promise rejects, Noldova Desktop Sample opens
   * the link in the system's browser instead and logs to the registering
   * part's module only the kind of the failure, such as `TypeError`, never its
   * message, which could hold the address.
   *
   * @param url The link, an http or https address.
   */
  openAsync(url: string): Promise<void>;
}

/**
 * Text a window part selects itself rather than as a field's or the page's
 * selection, such as a terminal's, which the part registers with
 * {@link IWindowPartContext.registerSelectionSource} so the window's Copy
 * reaches it.
 */
export interface ISelectionSource {
  /**
   * Whether anything is selected now; the window asks when it shows Copy and
   * when Copy runs.
   */
  hasSelection(): boolean;

  /**
   * The selected text, as Copy writes it to the clipboard.
   */
  readSelection(): string;
}

/**
 * A window part's own undo, such as a Git client's last write, which the part
 * gives the window with {@link IWindowPartContext.provideUndo} so Edit → Undo
 * and Mod+Z reach it while nothing editable has the focus.
 */
export interface IUndoProvider {
  /**
   * Whether there is anything to undo now; the window asks when it shows
   * Undo, which it greys when the answer is `false`, and again before Undo
   * runs. The window reads it in a signal's context, so a part that keeps the
   * answer in a signal has the menu follow it.
   */
  canUndo(): boolean;

  /**
   * Undoes the part's last action. The window runs it as it runs a command,
   * once for each Undo, and reports a rejection as it reports a command's.
   */
  undoAsync(): Promise<void>;
}

/**
 * A layer a window part opened over one of its web views with
 * {@link IWebViewHandle.openLayerAsync}. It closes when
 * {@link IWebViewLayer.close} is called, when the view opens another layer,
 * and when the view, its pane or the part closes.
 */
export interface IWebViewLayer<T> {
  /**
   * The layer's component, created with the part's
   * {@link WindowPartTokens}; the part sets its inputs with `setInput`.
   */
  readonly componentRef: ComponentRef<T>;

  /**
   * Resolves once, when the layer closes, whichever way it closes.
   */
  readonly closed: Promise<void>;

  /**
   * Closes the layer and its window; does nothing once it is closed.
   */
  close(): void;
}

/**
 * A dialog a window part opened with
 * {@link IWindowPartContext.openDialogAsync}. It closes when
 * {@link IWindowDialog.close} is called and when the part is withdrawn; focus
 * then goes back to where it was, when that is still there. The component
 * hears its own close button and Escape through the kit's dialog, and closes
 * it.
 */
export interface IWindowDialog<T> {
  /**
   * The dialog's component, whose inputs the part sets and whose outputs it
   * hears; nullable as in the CDK's `DialogRef`.
   */
  readonly componentRef: ComponentRef<T> | null;

  /**
   * Resolves once, when the dialog closes, whichever way it closes.
   */
  readonly closed: Promise<void>;

  /**
   * Closes the dialog; does nothing once it is closed.
   */
  close(): void;
}

/**
 * A palette a window part opened with
 * {@link IWindowPartContext.openBelowWindowRowAsync}, just under the window
 * row. It closes on a pointer outside it, on Escape that it doesn't handle
 * itself, when the window row moves away or is hidden, when the part is
 * withdrawn, when the command search opens, and when
 * {@link IWindowPalette.close} is called; focus then goes back to where it
 * was, when that is still there.
 */
export interface IWindowPalette<T> {
  /**
   * The palette's component, created with the part's
   * {@link WindowPartTokens}.
   */
  readonly componentRef: ComponentRef<T>;

  /**
   * Resolves once, when the palette closes, whichever way it closes.
   */
  readonly closed: Promise<void>;

  /**
   * Closes the palette; does nothing once it is closed.
   */
  close(): void;
}

/**
 * A module's window part: what the window activates, asks to continue after
 * the runtime starts again, and deactivates. A module's window part exports
 * it as `windowPart` from its `src/api/index.ts`, where the build finds it.
 * Activation stays light; a part loads heavy code when its first view opens.
 */
export interface IWindowPart {
  /**
   * Receives the system associations on startup, on focus and after a choice.
   * Only the product's browser module receives this callback.
   * @param http Whether this app handles HTTP by default, or null if unknown.
   * @param https Whether this app handles HTTPS by default, or null if unknown.
   * @param askAsync Requests a choice from the system. Call only from a person's button press.
   */
  defaultBrowserChanged?(http: boolean | null, https: boolean | null, askAsync: () => Promise<void>): void;

  /**
   * Opens a system link in a new foreground tab after layout restoration.
   * Only the product's browser module receives these links.
   * @param address An untrusted HTTP or HTTPS address or a saved page’s display address.
   * Set opensLocal and keepsAsking, leaving countsAsPress off so a saved Allow does not apply.
   * @param isStartup True only for the first link that started the app.
   * @param instance For a saved page only, the document instance chosen by the main process.
   * Use it once in the receiving window. The id alone gives no file access.
   * The main process keeps the path and checks the tab’s saved session and profile.
   * Ignoring the instance leaves the file closed. Web links omit this argument.
   */
  openBrowserLink?(address: string, isStartup?: boolean, instance?: string): void;

  /**
   * The module's id, which is its folder's name.
   */
  readonly moduleId: string;

  /**
   * The padding of the module's views and documents that declare none.
   * Leaving it out keeps the shell's padding.
   *
   * @example
   * ```ts
   * import { Component } from "@angular/core";
   * import { ContentPadding, DockSide, type IWindowPart, type IWindowPartContext, ViewContribution } from "@noldova/desktop.window";
   *
   * @Component({ selector: "nol-terminal-panel", template: "<div class=\"terminal\"></div>" })
   * export class TerminalPanelComponent {
   * }
   *
   * export class TerminalWindowPart implements IWindowPart {
   *   public readonly moduleId: string = "terminal";
   *   public readonly padding: ContentPadding = ContentPadding.None;
   *
   *   public activateAsync(context: IWindowPartContext): Promise<void> {
   *     context.registerView(new ViewContribution("terminal.panel", "Terminal", "terminal", DockSide.Bottom, true, () => Promise.resolve(TerminalPanelComponent)));
   *     return Promise.resolve();
   *   }
   *
   *   public reconnectAsync(): Promise<boolean> {
   *     return Promise.resolve(true);
   *   }
   *
   *   public deactivateAsync(): Promise<void> {
   *     return Promise.resolve();
   *   }
   * }
   * ```
   */
  readonly padding?: ContentPadding;

  /**
   * Registers the part's contributions through its context. The window
   * calls it once, in module order, after the parts of the module's
   * dependencies have activated.
   *
   * @param context The part's context, which it keeps until it deactivates.
   * @returns A promise that settles once the part has activated; a rejection
   * fails the part in this window alone and withdraws its contributions.
   * @example
   * ```ts
   * import { type IWindowPart, type IWindowPartContext, StatusBarItemContribution, StatusBarItemState, StatusBarSide } from "@noldova/desktop.window";
   *
   * export class ClockWindowPart implements IWindowPart {
   *   public readonly moduleId: string = "clock";
   *
   *   public activateAsync(context: IWindowPartContext): Promise<void> {
   *     context.registerStatusBarItem(new StatusBarItemContribution("clock.time", StatusBarSide.Right, new StatusBarItemState("12:00")));
   *     return Promise.resolve();
   *   }
   *
   *   public reconnectAsync(): Promise<boolean> {
   *     return Promise.resolve(false);
   *   }
   *
   *   public deactivateAsync(): Promise<void> {
   *     return Promise.resolve();
   *   }
   * }
   * ```
   */
  activateAsync(context: IWindowPartContext): Promise<void>;

  /**
   * Asks the part, once the runtime is ready again, whether it continues
   * with its context, contributions, views and documents. Before resolving
   * true, the part reads again through its context everything it took from
   * the runtime, including its notifications, because the new runtime may
   * hold other state and events sent while it was away are lost. A document
   * the part opens from here, or from anything else it runs while the window
   * reconnects, waits for the reconnect to end, then opens as at any other
   * time, in the order asked, each in front, so the last one is active.
   *
   * @returns A promise of true when the part continues, or false to have the
   * window deactivate it and activate it again, which is always safe; a
   * rejection rebuilds it the same way and logs the failure.
   * @example
   * ```ts
   * import type { JsonValue } from "@noldova/context.json";
   * import type { IWindowPart, IWindowPartContext } from "@noldova/desktop.window";
   *
   * export class NotesWindowPart implements IWindowPart {
   *   private context: IWindowPartContext | null = null;
   *
   *   public readonly moduleId: string = "notes";
   *   public notes: JsonValue = null;
   *
   *   public async activateAsync(context: IWindowPartContext): Promise<void> {
   *     this.context = context;
   *     this.notes = await context.requestAsync("notes.list", null);
   *   }
   *
   *   public async reconnectAsync(): Promise<boolean> {
   *     if (this.context === null)
   *       return false;
   *     this.notes = await this.context.requestAsync("notes.list", null);
   *     return true;
   *   }
   *
   *   public deactivateAsync(): Promise<void> {
   *     this.context = null;
   *     this.notes = null;
   *     return Promise.resolve();
   *   }
   * }
   * ```
   */
  reconnectAsync(): Promise<boolean>;

  /**
   * Releases what the part holds besides its contributions, such as timers.
   * The window calls it in reverse module order and then withdraws the
   * part's contributions, subscriptions and notifications itself.
   *
   * @returns A promise that settles once the part has released them.
   * @example
   * ```ts
   * import type { IWindowPart } from "@noldova/desktop.window";
   *
   * export class TickerWindowPart implements IWindowPart {
   *   private timer: ReturnType<typeof setInterval> | null = null;
   *
   *   public readonly moduleId: string = "ticker";
   *
   *   public activateAsync(): Promise<void> {
   *     this.timer = setInterval(() => undefined, 1000);
   *     return Promise.resolve();
   *   }
   *
   *   public reconnectAsync(): Promise<boolean> {
   *     return Promise.resolve(true);
   *   }
   *
   *   public deactivateAsync(): Promise<void> {
   *     if (this.timer !== null)
   *       clearInterval(this.timer);
   *     return Promise.resolve();
   *   }
   * }
   * ```
   */
  deactivateAsync(): Promise<void>;
}

/**
 * What the window gives a window part: registration of its contributions,
 * and access to commands, notifications, documents, the runtime and
 * settings. A part reaches only its own module's names and its dependencies',
 * `<module id>.<name>`; it registers only names its module declares in
 * `module.json`. Everything it registers is withdrawn when it deactivates.
 * After that, the context ignores what would register, mark or post
 * something, or change the window's tabs, such as a call from a load that
 * finishes late: it still refuses a name or value a live context refuses, but
 * registers no contribution, provider or listener, opens, changes, closes or
 * shows no document or view, shows none in a view dialog, shows no link
 * menu, becomes no in-app browser, sets no badge,
 * marks no tab, shows no notification, and the functions it returns do
 * nothing. A document or view a part asks to open, change or close during
 * an activation that then fails is never opened, changed or closed. The
 * calls that reach the system do nothing after a withdraw either:
 * `chooseFolderAsync` answers `null` and `saveFileAsync` answers
 * `FileSaveOutcome.Cancelled` without showing a dialog, and `openLinkAsync`,
 * `openFileAsync` and `showInFolderAsync` open and show nothing. Their
 * refusals live in the main process, so these five answer without checking
 * their values. `chooseFilePathAsync` answers `null` without showing a
 * dialog, still refusing options a live context refuses.
 * `chooseFilesAsync` and `grantFilesAsync` answer no files,
 * still refusing a lifetime a live context refuses, and a withdraw ends every
 * file grant the part holds, including those a request still pending
 * answers.
 *
 * A part may call the context from an Angular `effect` or `computed`: each
 * call reads the window's own state untracked, so the caller never comes to
 * depend on it and the call's own changes never run the effect again. The
 * signals the context hands out, such as `agentControl`, `keyOf` and
 * `viewDockOf`, stay tracked when the part reads them.
 */
export interface IWindowPartContext {
  /**
   * The part's web views: it opens them for its own panes, and every one it
   * still holds closes when it deactivates.
   */
  readonly webViews: IWindowWebViews;

  /**
   * The module's own secrets in this machine's secret store, which the part
   * saves, replaces, removes and checks but never reads back: only the
   * module's runtime part reads a value, as `documents/MODULES.md` says.
   */
  readonly secrets: IWindowSecrets;

  /**
   * The app's own microphone: what it does, and the button that starts it.
   */
  readonly microphone: IWindowMicrophone;

  /**
   * The window's {@link TimeFormatService}, the one its root injector holds
   * and the part's components inject, for the code that runs outside them,
   * such as {@link IWindowPart.activateAsync}. A value written once, such as a
   * status bar item's tooltip, is written again when
   * {@link IWindowPartContext.onSettingChanged} reports a change of
   * `desktop.timeFormat` or `desktop.dateTimeFormat`.
   *
   * @example
   * ```ts
   * import { type IWindowPartContext, StatusBarItemContribution, StatusBarItemState, StatusBarSide } from "@noldova/desktop.window";
   *
   * export function showLastFetch(context: IWindowPartContext, fetchedAt: number): () => void {
   *   const state = (): StatusBarItemState => new StatusBarItemState("Fetched", { tooltip: `Last fetched ${context.timeFormats.dateTime(fetchedAt)}` });
   *   const item = context.registerStatusBarItem(new StatusBarItemContribution("git.fetched", StatusBarSide.Left, state()));
   *   const stops = ["desktop.timeFormat", "desktop.dateTimeFormat"].map(t => context.onSettingChanged(t, () => item.update(state())));
   *   return () => stops.forEach(t => t());
   * }
   * ```
   */
  readonly timeFormats: TimeFormatService;

  /**
   * Whether agent control is stopped and whether any agent session is open,
   * which the runtime keeps current through `desktop.agentControlChanged`;
   * null until the runtime first answers.
   *
   * @example
   * ```ts
   * import { type Signal, computed } from "@angular/core";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function isStopped(context: IWindowPartContext): Signal<boolean> {
   *   return computed(() => context.agentControl()?.isStopped === true);
   * }
   * ```
   */
  readonly agentControl: Signal<AgentControlState | null>;

  /**
   * The dock the window has maximized, which then fills the workspace, or
   * null while no dock is; `desktop.maximizeDock`, its key and Escape inside
   * the dock change it.
   *
   * @example
   * ```ts
   * import { type Signal, computed } from "@angular/core";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function isTerminalMaximized(context: IWindowPartContext): Signal<boolean> {
   *   const dock = context.viewDockOf("terminal.panel");
   *   return computed(() => context.maximizedDock() !== null && context.maximizedDock() === dock());
   * }
   * ```
   */
  readonly maximizedDock: Signal<DockSide | null>;

  /**
   * Whether any document's tab is open in the window, another module's, the
   * Settings and the Modules included, but not a view moved into the middle.
   * It is false until the window has read
   * its saved tabs, which {@link listOpenDocumentsAsync} waits for, and stays
   * true while a tab only moves.
   *
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function closeWithLastDocumentAsync(context: IWindowPartContext): Promise<void> {
   *   if (!context.hasDocuments())
   *     await context.closeWindowAsync();
   * }
   * ```
   */
  readonly hasDocuments: Signal<boolean>;

  /**
   * The name of the app the window part runs in, the app's
   * `desktop.product.name`, which the window starts with as its inputs'
   * `productName`. A module names no app itself, so it reads this where it
   * shows or sends the app's name, such as the description of a token it
   * asks a server for.
   *
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function tokenDescription(context: IWindowPartContext): string {
   *   return `${context.productName} sign-in`;
   * }
   * ```
   */
  readonly productName: string;

  /**
   * The key of the window the part runs in, which stays the same across
   * restarts: `main` for the app's first window, and `window-` with a UUID
   * for each other window of an app that allows many. The runtime part reads
   * the same key as `RequestContext.windowKey` on each request the window
   * sends, so a module keys by it what belongs to one window and comes back
   * with it after a restart, such as the folder the window works in.
   *
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function isFirstWindow(context: IWindowPartContext): boolean {
   *   return context.windowKey === "main";
   * }
   * ```
   */
  readonly windowKey: string;

  /**
   * Whether the window's app runs elevated, as administrator: true only on
   * Windows, in an instance started with "Run as administrator". That
   * instance runs beside the person's own, with its own runtime, so the
   * programs a module starts from it run as administrator too, and its window
   * row says "Administrator". Its data directory is the person's with
   * `-elevated` added, and starts with a copy of the person's settings, and
   * nothing else: no layout, window state or module state, which stay apart.
   * It never changes while the window runs.
   *
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function shellTitle(context: IWindowPartContext): string {
   *   return context.isElevated ? "Administrator: Terminal" : "Terminal";
   * }
   * ```
   */
  readonly isElevated: boolean;

  /**
   * Whether the app is a web browser itself, since its root `package.json`
   * names a module in `desktop.product.browserModule`. A part that speaks of
   * "your browser", or asks which browser to use, words it for the person who
   * is in one already. It never changes while the window runs.
   *
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function openTitle(context: IWindowPartContext): string {
   *   return context.isBrowserApp ? "Open in your default browser" : "Open in your browser";
   * }
   * ```
   */
  readonly isBrowserApp: boolean;

  /**
   * Whether the window is translucent now: true while any part's
   * {@link requestTranslucentWindow} holds, or the app's Window opacity is
   * below 100, and the system can draw it, which is Windows 11 with acrylic,
   * macOS with its window material, and a Linux desktop that composes windows
   * (a Wayland session). It stays false where the system can't, and under
   * forced colors, though a part asks, so a view keeps its opaque background
   * there. Below 100, Desktop paints each group's card, and the
   * `--nol-view-surface` token, at that opacity, so a view that paints
   * nothing behind itself shows one faded layer.
   *
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function backgroundAlpha(context: IWindowPartContext, opacity: number): number {
   *   return context.isWindowTranslucent() ? opacity : 1;
   * }
   * ```
   */
  readonly isWindowTranslucent: Signal<boolean>;

  /**
   * Registers one of the module's views.
   *
   * @param view The view, which the module declares in
   * `contributes.views`.
   * @throws Error synchronously when the view belongs to another module, the
   * module does not declare it, or it is already registered.
   * @example
   * ```ts
   * import { Component } from "@angular/core";
   * import { DockSide, type IWindowPartContext, ViewContribution } from "@noldova/desktop.window";
   *
   * @Component({ selector: "nol-notes-list", template: "<ul></ul>" })
   * export class NotesListComponent {
   * }
   *
   * export function registerList(context: IWindowPartContext): void {
   *   context.registerView(new ViewContribution("notes.list", "Notes", "notes", DockSide.Left, true, () => Promise.resolve(NotesListComponent)));
   * }
   * ```
   */
  registerView(view: ViewContribution): void;

  /**
   * Registers one of the module's documents.
   *
   * @param document The document, which the module declares in
   * `contributes.documents`.
   * @throws Error synchronously when the document belongs to another module,
   * the module does not declare it, or it is already registered.
   * @example
   * ```ts
   * import { Component } from "@angular/core";
   * import { DocumentContribution, type IWindowPartContext } from "@noldova/desktop.window";
   *
   * @Component({ selector: "nol-notes-editor", template: "<textarea></textarea>" })
   * export class NotesEditorComponent {
   * }
   *
   * export function registerEditor(context: IWindowPartContext): void {
   *   context.registerDocument(new DocumentContribution("notes.note", () => Promise.resolve(NotesEditorComponent)));
   * }
   * ```
   */
  registerDocument(document: DocumentContribution): void;

  /**
   * Registers the module's placeholder, which the documents area shows while
   * no document is open, such as a start page with ways to begin.
   *
   * @param placeholder The placeholder, which the module declares in
   * `contributes.placeholders`.
   * @throws Error synchronously when the placeholder belongs to another
   * module, the module does not declare it, or a placeholder is already
   * registered, since the window shows one.
   * @example
   * ```ts
   * import { Component } from "@angular/core";
   * import { type IWindowPartContext, PlaceholderContribution } from "@noldova/desktop.window";
   *
   * @Component({ selector: "nol-notes-start", template: "<button type=\"button\">New note</button>" })
   * export class NotesStartComponent {
   * }
   *
   * export function registerStart(context: IWindowPartContext): void {
   *   context.registerPlaceholder(new PlaceholderContribution("notes.start", () => Promise.resolve(NotesStartComponent)));
   * }
   * ```
   */
  registerPlaceholder(placeholder: PlaceholderContribution): void;

  /**
   * Registers one of the module's Settings pages, which Settings shows
   * among the pages under the title its `settings.json` gives, with the
   * module's component in the content column, followed by the settings of
   * the modules that depend on this one and name the page's title as their
   * page; until the part registers it, the page shows that it is loading,
   * and while the module is failed or blocked it shows why.
   *
   * @param page The page, which the module declares in
   * `contributes.settingsPages` and in its `settings.json`'s `pages`.
   * @throws Error synchronously when the page belongs to another module,
   * the module does not declare it, or it is already registered.
   * @example
   * ```ts
   * import { Component } from "@angular/core";
   * import { type IWindowPartContext, SettingsPageContribution } from "@noldova/desktop.window";
   *
   * @Component({ selector: "nol-notes-sync", template: "<section class=\"nol-settings-group\"></section>" })
   * export class NotesSyncComponent {
   * }
   *
   * export function registerSync(context: IWindowPartContext): void {
   *   context.registerSettingsPage(new SettingsPageContribution("notes.sync", () => Promise.resolve(NotesSyncComponent)));
   * }
   * ```
   */
  registerSettingsPage(page: SettingsPageContribution): void;

  /**
   * Gives Settings search the rows one of the module's own pages draws, so a
   * search finds them as it finds settings: it matches each row's title and
   * description and shows the page with its matching rows, and opening a row
   * opens the page, scrolls the element marked `data-setting="<id>"` into
   * view once the page's component draws it, and marks it until the person
   * leaves the page or searches again.
   *
   * The part can call it at any time, its page's component too through the
   * same context, so the rows follow what the page shows; the rows go when
   * the part deactivates.
   *
   * @param page The page, which the module declares in
   * `contributes.settingsPages` and in its `settings.json`'s `pages`.
   * @param rows The page's rows, which replace its earlier ones; an empty
   * list clears them.
   * @throws Error synchronously when the page or a row's id belongs to
   * another module, or the module does not declare the page.
   * @throws ArgumentException synchronously when two rows have the same id.
   * @example
   * ```ts
   * import { type IWindowPartContext, SettingsRow } from "@noldova/desktop.window";
   *
   * export function showSyncRows(context: IWindowPartContext): void {
   *   context.setSettingsRows("notes.sync", [
   *     new SettingsRow("notes.sync.server", "Sync server", "Where your notes sync to."),
   *     new SettingsRow("notes.sync.interval", "Sync every")
   *   ]);
   * }
   * ```
   */
  setSettingsRows(page: string, rows: readonly SettingsRow[]): void;

  /**
   * Registers one of the module's commands, which then runs in this window.
   *
   * @param command The command, which the module declares in
   * `contributes.commands`.
   * @throws Error synchronously when the command belongs to another module,
   * the module does not declare it, or a command of that name is already
   * registered.
   * @example
   * ```ts
   * import { CommandContribution, type IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function registerNewNote(context: IWindowPartContext): void {
   *   context.registerCommand(new CommandContribution("notes.new", "New note", "add", "Mod+Alt+N", () => context.requestAsync("notes.create", null)));
   * }
   * ```
   */
  registerCommand(command: CommandContribution): void;

  /**
   * Registers one of the module's search sources, whose recent items and
   * matches the window's search shows in a group and a filter of their own.
   *
   * @param source The source, named `<module id>.<name>`.
   * @throws Error synchronously when the source belongs to another module or
   * a source of that name is already registered.
   * @example
   * ```ts
   * import { SearchAnswer, SearchSourceContribution, type IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function registerNotesSearch(context: IWindowPartContext): void {
   *   context.registerSearchSource(new SearchSourceContribution("notes.notes", "Notes", "notes", "Notes", null, "description",
   *     () => Promise.resolve([]), () => Promise.resolve(new SearchAnswer([]))));
   * }
   * ```
   */
  registerSearchSource(source: SearchSourceContribution): void;

  /**
   * Registers one of the module's status-bar items.
   *
   * @param item The item, which the module declares in
   * `contributes.statusBarItems`.
   * @returns The registered item, which the part updates or hides.
   * @throws Error synchronously when the item belongs to another module, the
   * module does not declare it, it is already registered, or its command
   * belongs to neither the module nor a dependency.
   * @example
   * ```ts
   * import { type IWindowPartContext, type StatusBarItem, StatusBarItemContribution, StatusBarItemState, StatusBarSide } from "@noldova/desktop.window";
   *
   * export function registerCount(context: IWindowPartContext): StatusBarItem {
   *   return context.registerStatusBarItem(new StatusBarItemContribution("notes.count", StatusBarSide.Left,
   *     new StatusBarItemState("3 notes", { command: "notes.showList" })));
   * }
   * ```
   */
  registerStatusBarItem(item: StatusBarItemContribution): StatusBarItem;

  /**
   * Registers one of the module's top-bar actions.
   *
   * @param action The action, which the module declares in
   * `contributes.topBarActions`.
   * @returns The registered action, which the part updates or hides.
   * @throws Error synchronously when the action belongs to another module,
   * the module does not declare it, it is already registered, or its command
   * belongs to neither the module nor a dependency.
   * @example
   * ```ts
   * import { type IWindowPartContext, type TopBarAction, TopBarActionContribution, TopBarActionState } from "@noldova/desktop.window";
   *
   * export function registerSync(context: IWindowPartContext): TopBarAction {
   *   return context.registerTopBarAction(new TopBarActionContribution("notes.sync", new TopBarActionState("sync", "Sync notes", "notes.sync")));
   * }
   * ```
   */
  registerTopBarAction(action: TopBarActionContribution): TopBarAction;

  /**
   * Registers a step that saves the part's unsaved state when Noldova Desktop Sample
   * closes, quits for a newer build or restarts. The window runs every
   * part's steps and its own layout save together and closes only once they
   * settle. A step that rejects keeps Noldova Desktop Sample open: the window logs the
   * error and shows it as a notification naming the module, and the person
   * closes again once it is fixed. A part whose steps have not settled after
   * 4 seconds does not hold closing back: Noldova Desktop Sample closes, and the window
   * logs it and posts a warning naming the module.
   *
   * Reset layout runs the same steps, of each part that owns a view the reset
   * closes, before it closes any: a step that rejects leaves the layout as it
   * was, and a step still running after 4 seconds doesn't hold the reset back.
   * A part whose steps open another view each time they run is saved at most
   * three times; then the reset stops as it does for a step that rejects.
   *
   * When a person turns off the part's module, or one it depends on, in
   * Noldova Desktop Sample, the same steps run first, in every open window,
   * while the module still runs. No window takes input from then until the
   * module is off or stays on. The module's commands that are still running
   * end first; they and the steps have 4 seconds together. When a step
   * rejects, or they are still running after that time, the person is asked
   * whether to turn the module off anyway, and a command that ends later
   * starts no step. Text registered with `registerUnsavedText` that is still
   * registered once the steps are done counts as not saved. While another
   * question is open in that window, the person isn't asked: the module stays
   * on, and a notification says why. Once the module is off, the steps run
   * again, right before the part deactivates, as they do for a module turned
   * off in another way, such as from the command line; a step that rejects
   * then is reported but doesn't keep the part.
   *
   * @param save The step; it resolves once the state is saved.
   * @returns A function that removes the step; deactivation removes it too.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function saveDraftsOnClose(context: IWindowPartContext, saveDraftsAsync: () => Promise<void>): () => void {
   *   return context.registerSave(saveDraftsAsync);
   * }
   * ```
   */
  registerSave(save: () => Promise<void>): () => void;

  /**
   * Reports unsaved text without sending the text to the main process.
   * If the page fails to answer Close or Quit within five seconds, the person
   * must confirm before the window closes when a reported text would be lost
   * and they haven't accepted that yet.
   * Use {@link IWindowPartContext.registerSave} for the save step itself.
   * With `read`, a close or quit that has waited a second, or that ends with
   * the text still unsaved, tries to keep a copy of the text on the device. Use
   * {@link IWindowPartContext.readKeptTextsAsync} at the next start to get back
   * the copies it kept. Without `read`, the text stays in the page.
   * From then on the window tries to keep the copy up to date, also after the
   * person cancelled the close, until the text is released.
   * The text goes to a plain file: never pass `read` for a field that takes a
   * token, key or password.
   *
   * @param read Returns the text as it is now, with a key of its own in the
   * part's module. It may run several times during one close. Of two
   * registrations with the same key in one window, only the first is kept.
   * @returns A function to call after saving or discarding the text. Calling
   * it again has no effect. It also asks for the copy on the device to be
   * removed, which may still be going on when it returns.
   * Deactivating the part releases its registrations, and what is on the device
   * stays there, also when one of its views releases as it's destroyed; a part
   * that saves in its `deactivateAsync` calls
   * {@link IWindowPartContext.forgetKeptTextAsync}.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function protectDraft(context: IWindowPartContext): () => void {
   *   return context.registerUnsavedText();
   * }
   * ```
   */
  registerUnsavedText(read?: () => KeptText): () => void;

  /**
   * Reads the texts of this part's module that an earlier close or quit kept on
   * the device, because they couldn't be saved. They stay there until the part
   * calls {@link IWindowPartContext.forgetKeptTextAsync}, or a registration of
   * the same key kept them again and was released.
   * They are this window's own and those of windows that aren't open any more,
   * so two of them may have the same key: use each of them before you remove
   * the key.
   *
   * @returns A promise of the texts, the ones kept first in front; none when
   * the device has none or can't read them.
   * @example
   * ```ts
   * import type { KeptText } from "@noldova/desktop.protocol";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function listDraftsAsync(context: IWindowPartContext, chat: string): Promise<readonly KeptText[]> {
   *   return (await context.readKeptTextsAsync()).filter(t => t.key === chat);
   * }
   * ```
   */
  readKeptTextsAsync(): Promise<readonly KeptText[]>;

  /**
   * Removes this module's texts of one key from the device, because the module
   * saved or discarded them. A text that another window keeps under the key
   * stays, unless that window is closed and this one has read the text. A key
   * with no text does nothing.
   *
   * @param key The text's key.
   * @returns A promise that settles once the main process answered.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function forgetDraftAsync(context: IWindowPartContext, chat: string): Promise<void> {
   *   return context.forgetKeptTextAsync(chat);
   * }
   * ```
   */
  forgetKeptTextAsync(key: string): Promise<void>;

  /**
   * Registers a check that runs before the person closes a tab of one of the
   * part's own documents, so it can ask "Save changes?" and keep the tab open.
   * The tab's close button, Close tab, Close other tabs, Close tabs to the
   * right and a group's Close all ask the checks of the tabs they close one at
   * a time, in tab order, and stop at the first that answers `false`: that tab
   * and the ones after it stay open. A check that throws or rejects keeps its
   * tab open and is logged under the module; a check still running keeps its
   * tab open until it answers, and closing that tab again meanwhile doesn't
   * ask again. The part's own `closeDocument` and `forgetDocument`, and the
   * part's deactivation, close its tabs without asking.
   *
   * Closing the window and quitting ask each open document that has a check,
   * in turn, before the parts' saves; the first `false` keeps the window open,
   * or the app running. A check that hasn't answered after 10 seconds, counted
   * only while no dialog is open in the window, shows a notice naming the
   * document, with Keep open, which counts as `false`, and Close anyway, which
   * counts as `true`.
   *
   * @param document The document's name; one the part's module declares, with one check each.
   * @param check Answers whether the document instance may close.
   * @returns A function that removes the check; deactivation removes it too.
   * @throws Error synchronously when the document belongs to another module, is
   * undeclared, or already has a check.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function askBeforeClosing(context: IWindowPartContext, askAsync: (instance: string) => Promise<boolean>): () => void {
   *   return context.registerCloseCheck("notes.note", askAsync);
   * }
   * ```
   */
  registerCloseCheck(document: string, check: (instance: string) => Promise<boolean>): () => void;

  /**
   * Makes the Edit menu's and the text field menu's Copy follow a selection
   * the part keeps itself, such as a terminal's. While focus is in the
   * element, Copy is enabled when the source has a selection, and copies its
   * text through the window's own clipboard channel, as
   * `ClipboardWriter` writes, without any web permission. While the source
   * has nothing selected, Copy acts on a text field inside the element as
   * before. Cut, Paste and Select All, and Copy anywhere else, work as before.
   *
   * Register the narrowest element that holds the selection. When registered
   * elements are nested, Copy follows the innermost one around the focus, and
   * registering an element again replaces its source; the earlier remover
   * then leaves the new one in place.
   *
   * @param element The element whose focus, its own or a descendant's, makes
   * the source the one Copy follows.
   * @param source The selection.
   * @returns A function that removes the source; deactivation removes it too.
   * Copy ignores a source whose element has left the page, but the window
   * keeps it until it is removed, so the part calls the remover when it
   * discards the element.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function followTerminalSelection(context: IWindowPartContext, element: HTMLElement,
   *   terminal: { hasSelection(): boolean; getSelection(): string }): () => void {
   *   return context.registerSelectionSource(element, { hasSelection: () => terminal.hasSelection(), readSelection: () => terminal.getSelection() });
   * }
   * ```
   */
  registerSelectionSource(element: HTMLElement, source: ISelectionSource): () => void;

  /**
   * Gives the window the part's undo, which Edit → Undo and Mod+Z run while
   * the focus is on none of a text field, an editable element and an element
   * inside a registered selection source, and while a web view's page doesn't
   * have it; otherwise the native undo runs, as without a provider. Edit →
   * Undo is greyed while the provider takes Undo and
   * {@link IUndoProvider.canUndo} is `false`. On macOS the menu bar's Undo
   * takes Cmd+Z; on Windows and Linux the window takes Ctrl+Z, except inside
   * an element marked with {@link KeepsCtrlKeysDirective}.
   *
   * One provider at a time takes Undo in a window, from whichever module.
   *
   * @param provider The part's undo.
   * @returns A function that withdraws the provider, after which Undo is
   * native again; deactivation withdraws it too.
   * @throws {@link UndoProviderTakenException} when another part already
   * provides Undo in the window. After the part is withdrawn, it provides
   * nothing and returns a function that does nothing.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * import type { WriteHistory } from "./write-history.js";
   *
   * export function provideWriteUndo(context: IWindowPartContext, writes: WriteHistory): () => void {
   *   return context.provideUndo({ canUndo: () => writes.canUndo(), undoAsync: () => writes.undoLastAsync() });
   * }
   * ```
   */
  provideUndo(provider: IUndoProvider): () => void;

  /**
   * Opens the path the app was launched with in this window: a file or folder
   * given on the command line of a later start, or one macOS asks the app to
   * open, such as a file dropped on its Dock icon. Only an app that allows
   * many windows takes a path; it opens a new window for it, or gives the
   * first start's path to the window it restores last, as WINDOW.md says.
   * The window calls `open` once with the path, resolved against the folder
   * the start ran in, after its parts have activated. When no part has
   * registered by then, the window opens without the path and the main
   * process logs it.
   *
   * One part at a time opens paths in a window, from whichever module.
   *
   * @param open Called with the path, which may not exist; an error it
   * throws reaches the log under the module.
   * @returns A function that withdraws the opener; deactivation withdraws it
   * too.
   * @throws {@link PathOpenerTakenException} when another part already opens
   * paths in the window. After the part is withdrawn, it registers nothing
   * and returns a function that does nothing.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function openLaunchedFolder(context: IWindowPartContext): () => void {
   *   return context.registerPathOpener(path => context.openDocument("files.folder", path, path));
   * }
   * ```
   */
  registerPathOpener(open: (path: string) => void): () => void;

  /**
   * Supplies the rows and notes of one of the module's dynamic menu groups.
   * The window asks again whenever it builds the menu or toolbar, and leaves
   * out a row whose command belongs to neither the module nor a dependency,
   * and a group without rows and notes. A group with only a note shows in a
   * menu and a submenu; toolbars and a tab row's buttons show no notes.
   *
   * @param group The group's name, which the module's `menus.json` declares
   * as `dynamic`.
   * @param provider Returns the rows and notes, in their order, for the
   * context object the menu was opened with, `{}` in the main menu and toolbars.
   * @returns A function that withdraws the rows; deactivation withdraws them
   * too.
   * @throws Error synchronously when the group belongs to another module or
   * the module does not declare it as dynamic.
   * @example
   * ```ts
   * import { type IWindowPartContext, MenuRowContribution } from "@noldova/desktop.window";
   *
   * export function provideRecent(context: IWindowPartContext, recent: readonly string[]): () => void {
   *   return context.provideMenuGroup("notes.recent", () => recent.map(t => new MenuRowContribution("notes.open", { note: t }, t)));
   * }
   * ```
   */
  provideMenuGroup(group: string, provider: (context: JsonObject) => readonly (MenuRowContribution | MenuNoteContribution)[]): () => void;

  /**
   * Supplies the count one of the module's menu places shows on the row
   * that opens it as a submenu, such as "26 machines" on an SSH submenu,
   * drawn at the row's end in the muted text. The window asks again whenever
   * it builds the menu, with the same context object the submenu's rows get,
   * so a provider that reads signals keeps the count current. Null or blank
   * text shows no count.
   *
   * @param place The place's name, which the module's `menus.json`
   * declares.
   * @param provider Returns the count's text for the context object the menu
   * was opened with, `{}` in the main menu and toolbars, or null for none.
   * @returns A function that withdraws the count; deactivation withdraws it
   * too.
   * @throws Error synchronously when the place belongs to another module or
   * the module does not declare it.
   * @example
   * ```ts
   * import type { Signal } from "@angular/core";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function countMachines(context: IWindowPartContext, machines: Signal<readonly string[]>): () => void {
   *   return context.provideMenuCount("ssh.machines", () => machines().length === 1 ? "1 machine" : `${machines().length} machines`);
   * }
   * ```
   */
  provideMenuCount(place: string, provider: (context: JsonObject) => string | null): () => void;

  /**
   * Supplies the options of one of the module's dynamic choice settings.
   * Settings asks again whenever one of the module's settings changes and
   * whenever the part calls `refreshSettingOptions`, so the options can
   * follow the module's other settings and data the part loads. It keeps a
   * value that isn't among the options, marked unavailable, and shows the
   * value in a disabled field while no options are supplied, the provider
   * returns `null` because its data is still loading, or it throws or returns
   * two options with one value. Settings calls the provider synchronously
   * while it renders, outside any reactive context, so the provider may read
   * and write signals, and a signal it reads doesn't make Settings ask again.
   *
   * @param setting The setting's name, which the module's `settings.json`
   * declares as a `Choice` with `"dynamic": true`.
   * @param provider Returns the options for the module's settings in effect
   * for the application, by name; an option's value may be empty, such as
   * for a "Provider default" option; or `null` while the data they come
   * from is still loading, followed by `refreshSettingOptions` once it is.
   * @returns A function that stops supplying them; deactivation stops it
   * too, and a later call for the same setting replaces the provider.
   * @throws Error synchronously when the setting belongs to another module
   * or is not a dynamic choice.
   * @example
   * ```ts
   * import { SettingOption } from "@noldova/desktop.protocol";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function provideModels(context: IWindowPartContext, models: ReadonlyMap<string, readonly string[]>): () => void {
   *   return context.provideSettingOptions("notes.model", values =>
   *     (models.get(String(values["notes.account"])) ?? []).map(t => new SettingOption(t, t)));
   * }
   * ```
   */
  provideSettingOptions(setting: string, provider: (values: JsonObject) => readonly SettingOption[] | null): () => void;

  /**
   * Tells Settings that a dynamic choice setting's options changed, such as
   * when data the provider reads finished loading, so it asks the provider
   * again. Changes of the module's settings need no call.
   *
   * @param setting The setting's name, a dynamic choice of the module.
   * @throws Error synchronously when the setting belongs to another module
   * or is not a dynamic choice.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function modelsLoaded(context: IWindowPartContext): void {
   *   context.refreshSettingOptions("notes.model");
   * }
   * ```
   */
  refreshSettingOptions(setting: string): void;

  /**
   * Supplies the check of one of the module's checked text or list
   * settings. When the person commits a value in Settings, or an item of a
   * list, Settings asks the check:
   * a message refuses the value, which Settings doesn't save, and the field
   * keeps the refused text with the message under it until the person's
   * next commit, even when an earlier save lands meanwhile. Settings also
   * shows the message for a stored value the check refuses, without
   * changing it, until the person commits a value the check accepts. While
   * no check is supplied, such as before the part activates, Settings saves
   * any value within the text's length. A check that throws accepts the
   * value, and the part's log names the setting and the error's name, or
   * the type of what was thrown, never the value. Settings calls the check
   * synchronously, outside any reactive context, so a signal it reads
   * doesn't make Settings ask again.
   *
   * @param setting The setting's name, which the module's `settings.json`
   * declares as a `Text` or a `List` with `"checked": true`.
   * @param check Returns the message that tells the person why a value is
   * refused, in their terms, or `null` to accept it.
   * @returns A function that stops supplying it; deactivation stops it
   * too, and a later call for the same setting replaces the check.
   * @throws Error synchronously when the setting belongs to another module
   * or is not a checked text or list.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function checkSites(context: IWindowPartContext): () => void {
   *   return context.provideSettingCheck("notes.sites", value =>
   *     value.split(",").some(t => t.trim().includes(" ")) ? "Enter hosts, such as github.com, separated by commas." : null);
   * }
   * ```
   */
  provideSettingCheck(setting: string, check: (value: string) => string | null): () => void;

  /**
   * Sets or removes the line Settings shows under one of the module's
   * settings, such as when it last did what the setting asks for. The line is
   * plain text, and assistive technology reads it as part of the field's
   * description. Deactivation removes it.
   *
   * @param setting The setting's name, which the module's `settings.json`
   * declares.
   * @param note The line, or null to remove it.
   * @param action The button beside the line, which goes with the line; none
   * when left out.
   * @throws Error synchronously when the setting belongs to another module or
   * the module does not declare it.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function showLastSync(context: IWindowPartContext, time: string | null): void {
   *   context.setSettingNote("notes.sync", time === null ? null : `Last synced ${time}.`);
   * }
   * ```
   */
  setSettingNote(setting: string, note: string | null, action?: SettingNoteAction | null): void;

  /**
   * Sets or removes the badge of one of the module's views.
   *
   * @param view The view's name, which the module declares in
   * `contributes.views`.
   * @param badge The badge, or null to remove it.
   * @throws Error synchronously when the view belongs to another module or
   * the module does not declare it.
   * @example
   * ```ts
   * import { type IWindowPartContext, ViewBadge } from "@noldova/desktop.window";
   *
   * export function showUnread(context: IWindowPartContext, unread: number): void {
   *   context.setViewBadge("notes.list", unread === 0 ? null : new ViewBadge(unread, `${unread} unread notes`));
   * }
   * ```
   */
  setViewBadge(view: string, badge: ViewBadge | null): void;

  /**
   * Marks the tab of one of the module's views or documents as working. A
   * view's tab shows a spinner in place of its close glyph and reveals Close
   * when hovered or focused; a document's tab shows the spinner before its
   * title, in place of its image, status or glyph, and keeps Close at its end,
   * or a pulsing dot there when its document declares
   * {@link IDocumentContributionOptions.showsWorkDot}.
   * Either is marked busy for assistive technology, until every mark on it is
   * cleared or the part is withdrawn. Real work that should hold up
   * quitting is reported by the module's runtime part, not by this mark.
   *
   * @param name The view's or document's name, which the module declares in
   * `contributes.views` or `contributes.documents`.
   * @param instance The tab's instance, if it has one.
   * @returns A function that clears this mark; calling it again does nothing.
   * @throws Error synchronously when the name belongs to another module, the
   * module declares no such view or document, or the instance is not valid.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function syncNoteAsync(context: IWindowPartContext, note: string, sync: () => Promise<void>): Promise<void> {
   *   const clear = context.markWorking("notes.note", note);
   *   try {
   *     await sync();
   *   }
   *   finally {
   *     clear();
   *   }
   * }
   * ```
   */
  markWorking(name: string, instance?: string): () => void;

  /**
   * Marks the tab of one of the module's views or documents as waiting for the
   * person, such as for an answer to an approval. The tab shows a raised hand
   * in place of its close glyph, at the spinner's size and place, reveals Close
   * when hovered or focused, and its accessible name ends with "waiting for
   * your answer", or, for a document that declares
   * {@link IDocumentContributionOptions.showsWorkDot}, a still dot in the
   * warning color before its title in place of the hand, until every
   * waiting mark on it is cleared or the part is withdrawn. A tab that is
   * also marked working shows waiting, and isn't marked busy; it works again
   * once its waiting marks are cleared.
   *
   * @param name The view's or document's name, which the module declares in
   * `contributes.views` or `contributes.documents`.
   * @param instance The tab's instance, if it has one.
   * @returns A function that clears this mark; calling it again does nothing.
   * @throws Error synchronously when the name belongs to another module, the
   * module declares no such view or document, or the instance is not valid.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function askAsync(context: IWindowPartContext, chat: string, answer: () => Promise<boolean>): Promise<boolean> {
   *   const clear = context.markWaiting("chats.chat", chat);
   *   try {
   *     return await answer();
   *   }
   *   finally {
   *     clear();
   *   }
   * }
   * ```
   */
  markWaiting(name: string, instance?: string): () => void;

  /**
   * Marks the tab of one of the module's views or documents as having
   * something for the person that can wait, such as a question that blocks
   * nothing. The tab shows a dot in the accent color, still, or pulsing while
   * the tab is also marked working: a document's before its title, in place of
   * its image, status or glyph, with
   * {@link IDocumentContributionOptions.showsWorkDot} or without, and a view's
   * in place of its close glyph, which shows again when hovered or focused.
   * The tab's accessible name ends with the note, and the tab's row in the
   * list of all tabs shows the same dot and says the note too. While the
   * tab is also marked waiting, the waiting look and text stand instead.
   *
   * The note lasts until every note on the tab is cleared or the part is
   * withdrawn, also while the person moves the tab to another group; of
   * several, the latest one still set is said. Like the working and waiting
   * marks, it belongs to this window: Desktop doesn't keep it or carry it to
   * another window, so the part sets it again when it activates, and where the
   * person opens the same document in another window, the module's part there
   * marks the tab itself.
   *
   * @param name The view's or document's name, which the module declares in
   * `contributes.views` or `contributes.documents`.
   * @param note What the tab has for the person, short and in lower case
   * unless the app says otherwise, such as "for you, no rush".
   * @param instance The tab's instance, if it has one.
   * @returns A function that clears this note; calling it again does nothing.
   * @throws Error synchronously when the name belongs to another module, the
   * module declares no such view or document, the instance is not valid, or
   * the note is blank.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function showQuestion(context: IWindowPartContext, chat: string): () => void {
   *   return context.markNote("chats.chat", "for you, no rush", chat);
   * }
   * ```
   */
  markNote(name: string, note: string, instance?: string): () => void;

  /**
   * Tells whether a name belongs to the module or one of its dependencies,
   * which is what the part may reach.
   *
   * @param name A name, `<module id>.<name>`.
   * @returns True when the name's module id is the module's own or a
   * dependency's.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function canOpen(context: IWindowPartContext, command: string): boolean {
   *   return context.isAllowed(command);
   * }
   * ```
   */
  isAllowed(name: string): boolean;

  /**
   * Runs a command of the module or a dependency, in the window or in the
   * runtime, or Noldova Desktop's `desktop.search`, which opens search under the
   * filter of the source its `source` argument names, `desktop.openSettings`,
   * which opens Settings on the page its `page` argument names, at the setting
   * its `setting` argument names, brought into view and marked as one search
   * finds, or at the page's start without it, `desktop.maximizeDock`, which maximizes or restores the dock its `dock`
   * argument names, the dock of the tab its `tab` argument names, which must
   * be a tab of the module or a dependency, or the dock of the current group,
   * `desktop.splitTabRight` and `desktop.splitTabDown`, which move the tab
   * their `tab` argument names, a tab of the module or a dependency, into a
   * group of its own to the right of the one it is in or below it, and the
   * keyboard into the tab's page, `desktop.paste`, which pastes into the
   * module's own focused field or web view after the person's press on the
   * module's part, and answers null, or `desktop.restoreDatabase`, which asks the person whether to restore the
   * module's own database, whose id its `module` argument names, from the
   * backup made at its `backupMadeAt` argument, as the database's
   * `findRestorableAsync` gives it in the runtime.
   *
   * A `tab` argument is `view/` or `document/`, the contribution's name and,
   * for a tab with an instance, `/` and the instance, such as
   * `document/notes.note/12`. A split isn't enabled for a tab that can't leave
   * its group, such as a document alone in it, or that closed.
   *
   * A paste needs the person's own click or key within the last 5 seconds: on
   * the module's part, on a row of a menu the module opened or filled, or its
   * own shortcut. Typing doesn't count, and each press allows one paste. The
   * field gets the same `paste` event as from the paste key, and the call
   * answers null. Otherwise it rejects, and nothing reads the clipboard.
   *
   * @param name The command's name.
   * @param commandArguments The arguments; null when left out.
   * @returns A promise of the command's result; it rejects when the command
   * is not registered, not enabled or fails.
   * @throws Error synchronously when the command belongs to neither the
   * module nor a dependency, and is none of `desktop.search`,
   * `desktop.openSettings`, `desktop.maximizeDock`, `desktop.splitTabRight`,
   * `desktop.splitTabDown` and `desktop.restoreDatabase`, when a `tab`
   * argument names no tab of the module or a dependency, when a split has no
   * `tab` argument, or when
   * `desktop.restoreDatabase`'s `module` argument isn't the module's id.
   * @example
   * ```ts
   * import type { JsonValue } from "@noldova/context.json";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function openNote(context: IWindowPartContext, note: string): Promise<JsonValue> {
   *   return context.runCommandAsync("notes.open", { note });
   * }
   * ```
   */
  runCommandAsync(name: string, commandArguments?: JsonValue): Promise<JsonValue>;

  /**
   * Names the command the window would run for a key, so an element's own key
   * handler, which runs before the window's, can decide which keys to leave
   * to the window: an element that keeps Ctrl keys typically leaves its own
   * module's commands and every Ctrl+Shift key, and keeps other plain Ctrl
   * keys by preventing their default. The window reads the key with the
   * person's bindings and, inside an element marked with
   * {@link KeepsCtrlKeysDirective}, by its rule; in one of a module's views,
   * that module's own default key on F6 or Shift+F6 goes first. It names only an enabled
   * command it would run now, whether or not the key repeats or a handler
   * already prevented its default.
   *
   * @param event The key event, during its handling.
   * @returns The command's name, or `null` when the window runs none for the
   * key, including while text is being composed.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function isForShell(context: IWindowPartContext, event: KeyboardEvent): boolean {
   *   const command = context.findWindowCommand(event);
   *   return command === null || !(command.startsWith("terminal.") || event.shiftKey);
   * }
   * ```
   */
  findWindowCommand(event: KeyboardEvent): string | null;

  /**
   * Lists the enabled commands whose two-press shortcut starts with this
   * event. The first press alone runs none of them. Older windows omit
   * this method.
   *
   * @param event The first key press.
   * @returns The candidate names in dispatch order.
   *
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function candidates(context: IWindowPartContext, event: KeyboardEvent): readonly string[] {
   *   return context.findWindowCommands?.(event) ?? [];
   * }
   * ```
   */
  findWindowCommands?(event: KeyboardEvent): readonly string[];

  /**
   * Reads the key that runs a command, after the person's bindings, so a part
   * can show it beside the command's control. The signal follows the person's
   * bindings and the commands as they change.
   *
   * @param command The command's qualified name, such as `notes.newNote`.
   * @returns A signal of the command's key, or of `null` while the command
   * has no key or isn't registered.
   * @example
   * ```ts
   * import { type Signal, computed } from "@angular/core";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function newNoteHint(context: IWindowPartContext): Signal<string> {
   *   const key = context.keyOf("notes.newNote");
   *   return computed(() => key()?.label ?? "");
   * }
   * ```
   */
  keyOf(command: string): Signal<ICommandKey | null>;

  /**
   * Posts a notification of one of the module's kinds.
   *
   * @param post The notification; its commands belong to the module or a
   * dependency.
   * @returns A promise of the handle that dismisses it; it rejects
   * when the kind belongs to another module or the module does not declare
   * it, a command belongs to neither the module nor a dependency, or the
   * runtime refuses the post.
   * @example
   * ```ts
   * import { NotificationPost, NotificationSeverity, QualifiedName } from "@noldova/desktop.protocol";
   * import { type IWindowPartContext, type NotificationHandle } from "@noldova/desktop.window";
   *
   * export function announceSaved(context: IWindowPartContext): Promise<NotificationHandle> {
   *   return context.postNotificationAsync(new NotificationPost(QualifiedName.parse("notes.saved"), null, "Note saved", null, NotificationSeverity.Info, null, [], null));
   * }
   * ```
   */
  postNotificationAsync(post: NotificationPost): Promise<NotificationHandle>;

  /**
   * Shows a notification of one of the module's kinds only for the moment,
   * such as an offer to undo what the person just did: in this window alone,
   * closing by itself after a few seconds whatever its severity, and never in
   * the list of notifications, its unread count or the operating system. One
   * of the same kind and key takes the place of the one on screen. While Do
   * not disturb is on or the module is muted, it isn't shown, then or later.
   *
   * @param post The notification; its commands belong to the module or a
   * dependency.
   * @returns A function that closes it; nothing happens once it is gone or
   * another took its place.
   * @throws Error synchronously when the kind belongs to another module or
   * the module does not declare it, or a command belongs to neither the
   * module nor a dependency.
   * @example
   * ```ts
   * import { CommandRun, NotificationAction, NotificationPost, NotificationSeverity, QualifiedName } from "@noldova/desktop.protocol";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function offerUndo(context: IWindowPartContext): () => void {
   *   const undo = new NotificationAction("Undo", new CommandRun(QualifiedName.parse("notes.undoArchive"), null));
   *   return context.showMomentaryNotification(
   *     new NotificationPost(QualifiedName.parse("notes.archived"), "archived", "Note archived", null, NotificationSeverity.Info, null, [undo], null));
   * }
   * ```
   */
  showMomentaryNotification(post: NotificationPost): () => void;

  /**
   * Opens one of the module's documents at the end of the active document
   * group, or right after another of its open instances when
   * {@link IDocumentOptions.after} names one, or activates it where it is,
   * unless {@link IDocumentOptions.activate} is false. While the part first activates with a saved
   * layout, the document shows only when the layout holds it. An open document
   * keeps its look, changing only what the options give.
   *
   * @param name The document's name.
   * @param instance Which of the document's instances, such as a note's id.
   * @param title The tab's title.
   * @param options Whether it opens as a preview, its breadcrumb, its look,
   * the document it opens after and whether it becomes active; an ordinary, active tab with no breadcrumb, at
   * the end of the active group, when left out.
   * @throws Error synchronously when the document belongs to another module,
   * or the title or a breadcrumb segment is blank.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function previewNote(context: IWindowPartContext, note: string, title: string): void {
   *   context.openDocument("notes.note", note, title, { preview: true, breadcrumb: ["Notes", "Drafts"] });
   * }
   *
   * export function openLinkedNote(context: IWindowPartContext, from: string, note: string, title: string): void {
   *   context.openDocument("notes.note", note, title, { after: from });
   * }
   * ```
   */
  openDocument(name: string, instance: string, title: string, options?: IDocumentOptions): void;

  /**
   * Keeps an open preview of one of the module's documents, so the next
   * preview does not replace it.
   *
   * @param name The document's name.
   * @param instance The instance it opened with.
   * @throws Error synchronously when the document belongs to another module.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function keepEdited(context: IWindowPartContext, note: string): void {
   *   context.keepDocument("notes.note", note);
   * }
   * ```
   */
  keepDocument(name: string, instance: string): void;

  /**
   * Makes the page of one of the module's open documents now, while its tab
   * stays behind the one in front, such as a web page the person opened in a
   * tab behind, so it loads before they go there. The page lies in its place at
   * its full size, hidden and out of reach of the keyboard and the pointer, as
   * a page the person has left, and a web view in it loads. `WindowPartTokens.shown`
   * is false there until the tab shows for the first time, and the page
   * keeps rendering its changes until then. Without this call a
   * document's page is made when its tab first shows. Nothing happens when the document
   * isn't open or its page is already made. While a dock is maximized, the
   * page is made too, hidden where the documents show again. Closing the
   * document ends the call. Each page takes memory and
   * time, so a module that opens many asks for a few at a time.
   *
   * @param name The document's name.
   * @param instance The instance it opened with.
   * @throws Error synchronously when the document belongs to another module.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function openBehind(context: IWindowPartContext, note: string, title: string): void {
   *   context.openDocument("notes.note", note, title, { activate: false });
   *   context.prepareDocument("notes.note", note);
   * }
   * ```
   */
  prepareDocument(name: string, instance: string): void;

  /**
   * Closes one of the module's documents: its tab closes as when the person
   * closes it, the next tab of its group shows, and a view dialog showing it
   * closes. Back and Forward keep it as a place; for a document whose subject
   * is gone, use {@link IWindowPartContext.forgetDocument}.
   * {@link onDocumentClosed} does not hear of it. Nothing happens when the
   * document is not open.
   *
   * @param name The document's name.
   * @param instance The instance it opened with.
   * @throws Error synchronously when the document belongs to another module.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function closeNote(context: IWindowPartContext, note: string): void {
   *   context.closeDocument("notes.note", note);
   * }
   * ```
   */
  closeDocument(name: string, instance: string): void;

  /**
   * Removes one of the module's documents from Back and Forward, and closes
   * it as {@link IWindowPartContext.closeDocument} does, for a document whose
   * subject is gone, such as a deleted note. A document closed any other
   * way stays a place that Back and Forward reopen.
   *
   * @param name The document's name.
   * @param instance The instance it opened with.
   * @throws Error synchronously when the document belongs to another module.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function forgetDeleted(context: IWindowPartContext, note: string): void {
   *   context.forgetDocument("notes.note", note);
   * }
   * ```
   */
  forgetDocument(name: string, instance: string): void;

  /**
   * Changes the title or breadcrumb of one of the module's open documents,
   * such as after the person renames or moves a note, a tab in the
   * background included. Nothing shows when the document is not open.
   * A change made before the window's saved layout loads applies once it
   * has, over the title saved with the layout; a later close or
   * {@link openDocument} of the document, also before the load, drops it.
   *
   * @param name The document's name.
   * @param instance The instance it opened with.
   * @param update The new title, breadcrumb or both.
   * @throws Error synchronously when the document belongs to another module,
   * the title, a breadcrumb segment or the breadcrumb's glyph is blank, or the
   * glyph comes without a breadcrumb.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function renameNote(context: IWindowPartContext, note: string, title: string): void {
   *   context.updateDocument("notes.note", note, { title });
   * }
   * ```
   */
  updateDocument(name: string, instance: string, update: IDocumentUpdate): void;

  /**
   * Listens for the person closing a tab of one of the module's documents,
   * such as to delete a record kept for each open page. A preview that
   * another preview replaces closes too. It never hears of a close made by
   * {@link closeDocument} or {@link forgetDocument}, the part deactivating
   * or the window going away. The part's deactivation removes the listener;
   * an error it throws is reported and the other listeners still hear. A
   * close the person makes while no listener of the document is registered,
   * such as while the part is inactive or reactivating, waits: the part's
   * next activation leaves that tab closed even when it reopens the
   * instance with {@link openDocument}, and the document's listeners hear
   * the close when that activation ends. Opening the instance after an
   * activation drops the waiting close.
   *
   * @param name The document's name.
   * @param listener Called with the instance whose tab closed.
   * @returns A function that removes the listener.
   * @throws Error synchronously when the document belongs to another module
   * or the module does not declare it.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function dropClosedPages(context: IWindowPartContext, drop: (page: string) => void): () => void {
   *   return context.onDocumentClosed("browser.page", drop);
   * }
   * ```
   */
  onDocumentClosed(name: string, listener: (instance: string) => void): () => void;

  /**
   * Lets the person move tabs of one of the module's documents to another
   * window of the app: by dragging a tab out of its window, onto another
   * window's tabs, or with Move to window in the tab's menu. Without a
   * listener the document's tabs stay in their window. The listener runs in
   * the window the tab leaves, before the tab closes there; when its promise
   * settles, the tab opens in the other window with the same instance, so
   * the part saves there what its document needs to come back, and closes
   * nothing: another tab of the group or the other window may still refuse,
   * and then the same tab stays open with the same view. From the listener's
   * call until the tab has moved or stays, the tab takes no input, and a close
   * of it waits. The tab's close after a move tells no {@link onDocumentClosed}
   * listener. When the promise rejects or doesn't settle within 4 seconds, the
   * tab stays and the error is reported; it stays too when the listener is
   * removed or replaced meanwhile. The part's deactivation removes the
   * listener. A document has one listener; a later one takes its place.
   *
   * @param document The document's name.
   * @param listener Called with the instance whose tab leaves the window.
   * @returns A function that removes the listener.
   * @throws Error synchronously when the document belongs to another module
   * or the module does not declare it.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function letPagesMove(context: IWindowPartContext, saveAsync: (page: string) => Promise<void>): () => void {
   *   return context.onDocumentLeaving("browser.page", saveAsync);
   * }
   * ```
   */
  onDocumentLeaving(document: string, listener: (instance: string) => Promise<void>): () => void;

  /**
   * Listens for the person closing a group of tabs to keep it, just before its
   * tabs close, so the part can open it again later with {@link openTabGroup}.
   * A group whose close a tab's close check refuses is not told of, and an
   * error a listener throws is reported while the group still closes. Only the
   * tabs that close are told of, not one that closed before.
   *
   * @param document The name of the module's document whose tabs the group holds.
   * @param listener Called with the group's name, color and instances in order.
   * @returns A function that removes the listener.
   * @throws Error synchronously when the document belongs to another module
   * or the module does not declare it.
   * @example
   * ```ts
   * import type { IKeptTabGroup, IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function keepClosedGroups(context: IWindowPartContext, keep: (group: IKeptTabGroup) => void): () => void {
   *   return context.onTabGroupClosing("browser.page", keep);
   * }
   * ```
   */
  onTabGroupClosing(document: string, listener: (group: IKeptTabGroup) => void): () => void;

  /**
   * Puts open documents of the module into a new group of tabs, all in the side
   * of a split page that holds most of them. A call while the part activates
   * waits with the documents it opens, and does nothing when the window's
   * layout already holds one of the instances.
   *
   * @param document The document's name.
   * @param group The group's name, color and instances, of which those not open are left out.
   * @throws Error synchronously when the document belongs to another module
   * or the module does not declare it.
   * @example
   * ```ts
   * import type { IKeptTabGroup, IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function reopenGroup(context: IWindowPartContext, group: IKeptTabGroup): void {
   *   group.instances.forEach(t => context.openDocument("browser.page", t, "Page"));
   *   context.openTabGroup("browser.page", group);
   * }
   * ```
   */
  openTabGroup(document: string, group: IKeptTabGroup): void;

  /**
   * Listens for a person renaming a tab of one of the module's renamable
   * views or documents in place, as {@link IViewOptions.isRenamable} and
   * {@link IDocumentContributionOptions.isRenamable} declare it. Enter or
   * leaving the field keeps the title, trimmed; the listener hears it, or
   * an empty title, which asks for the part's own automatic title. Escape,
   * or a title the tab already shows, tells it nothing. The part owns the
   * name: the tab shows its old title until the part applies the new one
   * with {@link updateView} or {@link updateDocument}. The part's
   * deactivation removes the listener; an error it throws is reported and
   * the other listeners still hear.
   *
   * @param name The view's or document's name.
   * @param listener Called with the instance whose tab was renamed and the
   * kept title, empty for the automatic one.
   * @returns A function that removes the listener.
   * @throws Error synchronously when the view or document belongs to
   * another module, or the module does not register it as renamable.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function followRenames(context: IWindowPartContext, automaticTitle: (terminal: string) => string): () => void {
   *   return context.onTabRenamed("terminal.panel", (terminal, title) =>
   *     context.updateView("terminal.panel", terminal, { title: title === "" ? automaticTitle(terminal) : title }));
   * }
   * ```
   */
  onTabRenamed(name: string, listener: (instance: string, title: string) => void): () => void;

  /**
   * Lists the instances of one of the module's documents whose tabs are
   * open, such as to delete the records of pages with no tab, one the
   * person closed before it ever showed included. Asked while the part
   * activates, it answers once that activation ends, with the saved layout's
   * tabs in place and the waiting closes heard, so the part never awaits it
   * inside {@link IWindowPart.activateAsync}; asked later, it answers at once.
   *
   * @param name The document's name.
   * @returns A promise of the open instances, in tab order, or of `null`
   * when the part deactivates or its activation fails first, or when the part
   * asks while it reconnects before the window has read the saved layout,
   * since the saved tabs aren't known yet; it rejects when
   * the document belongs to another module or the module does not declare
   * it.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function pruneClosedPages(context: IWindowPartContext, prune: (open: readonly string[]) => void): void {
   *   void context.listOpenDocumentsAsync("browser.page").then(open => open === null ? undefined : prune(open));
   * }
   * ```
   */
  listOpenDocumentsAsync(name: string): Promise<readonly string[] | null>;

  /**
   * Opens a tab for an instance of one of the module's views with
   * instances, such as a new terminal, and activates it; one already open
   * activates where it is, with the new title, glyph and breadcrumb. Its
   * component gets the instance and title as its `instance` and `title`
   * inputs.
   *
   * While the part activates, until the promise its
   * {@link IWindowPart.activateAsync} returned resolves, an instance tab the
   * saved layout holds takes the new title, glyph and breadcrumb where it
   * is, without activating, and the saved instance tabs it does not reopen
   * by then close without {@link onViewClosed}.
   *
   * @param name The view's name.
   * @param instance Which of the view's instances, such as a terminal's id;
   * not blank.
   * @param title The tab's title.
   * @param options Its glyph, the group to open in and its breadcrumb, as
   * {@link IViewInstanceOptions} describes them.
   * @throws Error synchronously when the view belongs to another module or
   * is not a registered view with instances, or the instance, the title or a
   * breadcrumb segment is blank.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function openTerminal(context: IWindowPartContext, id: string, shell: string, tabGroup: string): void {
   *   context.openView("terminal.session", id, shell, { tabGroup });
   * }
   * ```
   */
  openView(name: string, instance: string, title: string, options?: IViewInstanceOptions): void;

  /**
   * Changes the title, glyph or breadcrumb of an open instance's tab, such
   * as after its shell changes the terminal's title or working folder.
   * Nothing happens when it is not open.
   *
   * @param name The view's name.
   * @param instance The instance it opened with.
   * @param update The new title, glyph, breadcrumb or any of them.
   * @throws Error synchronously when the view belongs to another module or
   * is not a registered view with instances, the instance, the title, a
   * breadcrumb segment or the breadcrumb's glyph is blank, or the breadcrumb's
   * glyph comes without a breadcrumb.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function retitleTerminal(context: IWindowPartContext, id: string, title: string): void {
   *   context.updateView("terminal.session", id, { title });
   * }
   * ```
   */
  updateView(name: string, instance: string, update: IViewUpdate): void;

  /**
   * Closes an instance's tab, such as while its terminal belongs to a chat
   * the app hides, or after its terminal's process exits: the next tab of
   * its group shows, a view dialog showing it closes, and
   * {@link onViewClosed} does not hear of it. Unless the options say not
   * to, the tab's place is kept, so that an {@link openView} of the
   * instance without `tabGroup` opens it there again, until that open or
   * until the part's activation ends without keeping it; a close for good
   * passes `keepPlace: false`. Nothing happens to the tab when it is not
   * open.
   *
   * @param name The view's name.
   * @param instance The instance it opened with.
   * @param options Whether to keep the tab's place.
   * @throws Error synchronously when the view belongs to another module or
   * is not a registered view with instances, or the instance is blank.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function closeExited(context: IWindowPartContext, id: string): void {
   *   context.closeView("terminal.session", id, { keepPlace: false });
   * }
   * ```
   */
  closeView(name: string, instance: string, options?: IViewCloseOptions): void;

  /**
   * Gives a group's front back to the tab that was in front before the
   * part's last {@link openView} of the instance that brought its tab there,
   * such as a detail view the part showed for a document when the person
   * leaves that document; a later open while the tab is still in front keeps
   * that tab to give back. Nothing happens when no open brought the tab
   * forward, or since then the person chose a tab in that group, or moved,
   * closed or added a tab there, or another open changed the group. The
   * focus stays where it is, and so does the group the tab commands act on.
   * Coming back to the front stays an {@link openView}.
   *
   * @param name The view's name.
   * @param instance The instance it opened with.
   * @throws Error synchronously when the view belongs to another module or
   * is not a registered view with instances, or the instance is blank.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function leaveNote(context: IWindowPartContext, id: string): void {
   *   context.returnView("notes.details", id);
   * }
   * ```
   */
  returnView(name: string, instance: string): void;

  /**
   * Closes the view dialog while it shows one of the module's views or
   * documents, with instances or without, such as after an action of the view
   * leads elsewhere: the dialog closes as when the person closes it, its view
   * returns to its tab if it came from one, and the focus returns where the
   * person's close returns it, or goes to the tab of a document the module
   * opened or activated since the dialog showed, as in the example below.
   * Nothing happens while the view or document
   * shows in a tab, or the dialog shows something else or nothing, so a view
   * never needs to know whether it shows in a dialog: it asks to close the
   * dialog either way.
   *
   * @param name The view's or document's name.
   * @param instance The instance the dialog must show for it to close; any
   * instance of the name when omitted.
   * @throws Error synchronously when the name belongs to another module or is
   * not one of the module's views or documents, or the instance is blank.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function startChat(context: IWindowPartContext, person: string): void {
   *   context.openDocument("chat.conversation", person, person);
   *   context.closeDialog("chat.people");
   * }
   * ```
   */
  closeDialog(name: string, instance?: string): void;

  /**
   * Shows one of the part's views without instances, such as a bottom
   * panel, and moves the focus into it, as choosing its tab with the
   * pointer does: to the element it last held there, else its first
   * focusable element, once the view shows one, such as after its part
   * loads, waiting up to 10 seconds unless the person moves the focus,
   * clicks or presses a key elsewhere first. {@link openView} only
   * activates an instance, and the shell's `desktop.toggleView` leaves the
   * focus on the view's tab. A view that is not open opens in its dock; an
   * open one activates where it is, wherever the person moved it, and the
   * dock that holds it shows, even when it was hidden or the narrow window
   * closed it.
   *
   * While the part activates, until the promise its
   * {@link IWindowPart.activateAsync} returned resolves, the view shows once
   * the window has loaded its layout.
   *
   * @param name The view's name.
   * @throws Error synchronously when the view belongs to another module or
   * is not a registered view without instances.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function showPanel(context: IWindowPartContext): void {
   *   context.showView("terminal.panel");
   * }
   * ```
   */
  showView(name: string): void;

  /**
   * Hides the dock that holds one of the part's view tabs, as the shell's
   * `desktop.toggleLeftDock`, `desktop.toggleRightDock` and
   * `desktop.toggleBottomDock` hide it: the dock keeps its tabs, so
   * {@link showView}, {@link openView} or the person shows the view again
   * where it was. A focus inside the dock goes back where it was before it
   * entered the dock, or to the active document, as when the person hides
   * it. The person may have moved the tab to any dock. Nothing happens when
   * the tab is not open, is outside a dock, such as among the documents, or
   * its dock is already hidden.
   *
   * @param name The view's name.
   * @param instance Which instance's tab, for a view with instances; left
   * out for a view without instances.
   * @throws Error synchronously when the view belongs to another module or
   * is not a registered view, the instance is left out for a view with
   * instances or given for one without, or the instance is blank.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function hideTerminal(context: IWindowPartContext, id: string): void {
   *   context.hideViewDock("terminal.session", id);
   * }
   * ```
   */
  hideViewDock(name: string, instance?: string): void;

  /**
   * Closes the window the part runs in as its close button does, so text
   * that isn't saved is asked about first and the person can keep the window
   * open. What the app does without a window stays the app's own: it quits
   * after the last one on Windows and Linux, unless it stays in the tray, and
   * runs on on macOS. After the part is withdrawn, it does nothing.
   *
   * @returns A promise that resolves once the window has been asked to
   * close, not once it is closed.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function closeEmptyWindowAsync(context: IWindowPartContext): Promise<void> {
   *   if (!context.hasDocuments())
   *     await context.closeWindowAsync();
   * }
   * ```
   */
  closeWindowAsync(): Promise<void>;

  /**
   * Grows the dock that holds one of the part's view tabs so the tab's
   * content shows at least a length, in rem, along the dock's axis: its
   * height in the bottom dock, its width in a side dock. The dock grows
   * once, when the tab's content first shows in a dock shorter than that, by
   * what it lacks and no further than the window allows; a content already
   * long enough grows nothing, and a later resize by the person stands.
   * Nothing grows while the tab is outside a dock, such as among the
   * documents. The tab may open after the call, as when the part opens it
   * next. A new call for the same tab takes the place of the one before.
   *
   * @param name The view's name.
   * @param minimum The length in rem the tab's content shows at least, above
   * 0.
   * @param instance Which instance's tab, for a view with instances; left
   * out for a view without instances.
   * @returns A function that ends the ask and puts the dock's earlier size
   * back, unless the person or another ask resized the dock since; it does
   * nothing once a later call for the same tab took the ask's place, or the
   * second time.
   * @throws Error synchronously when the view belongs to another module or
   * is not a registered view, the instance is left out for a view with
   * instances or given for one without, the instance is blank, or the
   * minimum is not a finite number above 0.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function showTall(context: IWindowPartContext, id: string): () => void {
   *   context.openView("terminal.session", id, "Sign in");
   *   return context.growViewDock("terminal.session", 20, id);
   * }
   * ```
   */
  growViewDock(name: string, minimum: number, instance?: string): () => void;

  /**
   * Asks for a translucent window. Each call is one request, and the window
   * is translucent while any request from any part holds and the system can
   * draw it; {@link isWindowTranslucent} says whether it is. While it is, the
   * shell's own surfaces keep their look and Desktop leaves unpainted the
   * area behind the content of each group whose shown tab belongs to the
   * part's module, so a view that paints its background with alpha shows the
   * system's material through it. A view paints that background from the
   * `--nol-view-surface` token, the opaque color Desktop would have painted
   * behind it. The part's requests end when the part is withdrawn.
   *
   * @returns A function that withdraws this request only; it does nothing the
   * second time, or once the part is withdrawn.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function seeThrough(context: IWindowPartContext, isOn: boolean): (() => void) | null {
   *   return isOn ? context.requestTranslucentWindow() : null;
   * }
   * ```
   */
  requestTranslucentWindow(): () => void;

  /**
   * Shows an accent edge on chosen sides of the card around the tab group
   * that holds one of the part's view tabs, as a view does to mark a state
   * that applies to all of it. Desktop draws the edge over the card's own
   * border, at the same box and radius, above the card's content, in the
   * accent color, or Highlight in forced colors; where two chosen sides meet,
   * the edge turns the corner. The group shows it while the tab is its shown
   * tab. The ask ends when the returned function runs, when the tab moves to
   * another group or closes, when a later call for the same tab takes its
   * place, or when the part is deactivated. Nothing shows when the tab isn't
   * open at the call.
   *
   * @param name The view's name.
   * @param sides The sides to mark, one or more, each once.
   * @param instance Which instance's tab, for a view with instances; left
   * out, or `undefined`, for a view without instances.
   * @param reach How far up the sides reach, {@link AccentEdgeReach.Card} when
   * left out; with {@link AccentEdgeReach.Content} they frame only the content
   * below the tab row.
   * @returns A function that ends the ask; it does nothing once the ask ended
   * otherwise, or the second time.
   * @throws Error synchronously when the view belongs to another module or
   * is not a registered view, the instance is left out for a view with
   * instances or given for one without, the instance is blank, or the sides
   * are empty, repeat one or name one that isn't an {@link AccentEdgeSide}, or
   * the reach isn't an {@link AccentEdgeReach}.
   * @example
   * ```ts
   * import { AccentEdgeSide, type IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function markLive(context: IWindowPartContext, id: string): () => void {
   *   return context.showViewAccentEdge("notes.page", [AccentEdgeSide.Top, AccentEdgeSide.End, AccentEdgeSide.Bottom, AccentEdgeSide.Start], id);
   * }
   * ```
   */
  showViewAccentEdge(name: string, sides: readonly AccentEdgeSide[], instance?: string, reach?: AccentEdgeReach): () => void;

  /**
   * Shows an accent edge on chosen sides of the card around the tab group
   * that holds one of the part's documents, as
   * {@link IWindowPartContext.showViewAccentEdge} does for a view's tab: over
   * the card's own border, at the same box and radius, above the card's
   * content, in the accent color, or Highlight in forced colors, turning the
   * corner where two chosen sides meet. The group shows it while the
   * document is its shown tab. The ask ends when the returned function runs,
   * when the document moves to another group or closes, when a later call
   * for the same document takes its place, or when the part is deactivated.
   * Nothing shows when the document isn't open at the call.
   *
   * @param name The document's name.
   * @param instance Which instance of the document.
   * @param sides The sides to mark, one or more, each once.
   * @param reach How far up the sides reach, {@link AccentEdgeReach.Card} when
   * left out; with {@link AccentEdgeReach.Content} they frame only the content
   * below the tab row.
   * @returns A function that ends the ask; it does nothing once the ask ended
   * otherwise, or the second time.
   * @throws Error synchronously when the document belongs to another module
   * or is not declared, the instance is blank, or the sides are empty, repeat
   * one or name one that isn't an {@link AccentEdgeSide}, or the reach isn't
   * an {@link AccentEdgeReach}.
   * @example
   * ```ts
   * import { AccentEdgeSide, type IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function markBroadcast(context: IWindowPartContext, session: string): () => void {
   *   return context.showDocumentAccentEdge("terminal.session", session, [AccentEdgeSide.Top, AccentEdgeSide.End, AccentEdgeSide.Bottom, AccentEdgeSide.Start]);
   * }
   * ```
   */
  showDocumentAccentEdge(name: string, instance: string, sides: readonly AccentEdgeSide[], reach?: AccentEdgeReach): () => void;

  /**
   * Reads which dock holds one of the part's view tabs, such as to know
   * whether {@link growViewDock} grows the tab's height or its width. The
   * signal holds {@link DockSide.Bottom} while the tab is in the bottom dock,
   * {@link DockSide.Left} or {@link DockSide.Right} while it is in a side
   * dock, and `null` while it is outside a dock, such as among the documents,
   * or not open, as before the part opens it or after it closes. It follows
   * the tab as the person or the part moves, opens or closes it; a hidden
   * dock still holds its tabs, so its side stays. Once the part deactivates,
   * a new call reads `null`.
   *
   * @param name The view's name.
   * @param instance Which instance's tab, for a view with instances; left
   * out for a view without instances.
   * @returns A signal of the dock's side, or of `null` while no dock holds
   * the tab.
   * @throws Error synchronously when the view belongs to another module or
   * is not a registered view, the instance is left out for a view with
   * instances or given for one without, or the instance is blank.
   * @example
   * ```ts
   * import { type Signal, computed } from "@angular/core";
   * import { DockSide, type IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function growsHeight(context: IWindowPartContext, id: string): Signal<boolean> {
   *   const dock = context.viewDockOf("terminal.session", id);
   *   return computed(() => dock() === DockSide.Bottom);
   * }
   * ```
   */
  viewDockOf(name: string, instance?: string): Signal<DockSide | null>;

  /**
   * Reads which tab group holds one of the part's view tabs, such as to know
   * which of its views a tab-row command acts on. The signal holds the
   * group's id, the same `tabGroup` that the tab-row commands of that group
   * get in their arguments, and `null` while the tab is not open, as before
   * the part opens it or after it closes. It follows the tab as the person or
   * the part moves it to another group, and as groups split, merge or are
   * restored; a hidden dock still holds its groups, so the id stays. Once the
   * part deactivates, a new call reads `null`.
   *
   * @param name The view's name.
   * @param instance Which instance's tab, for a view with instances; left
   * out for a view without instances.
   * @returns A signal of the group's id, or of `null` while no group holds
   * the tab.
   * @throws Error synchronously when the view belongs to another module or
   * is not a registered view, the instance is left out for a view with
   * instances or given for one without, or the instance is blank.
   * @example
   * ```ts
   * import { type Signal, computed } from "@angular/core";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function sharesGroup(context: IWindowPartContext, id: string, tabGroup: string): Signal<boolean> {
   *   const group = context.viewGroupOf("terminal.session", id);
   *   return computed(() => group() === tabGroup);
   * }
   * ```
   */
  viewGroupOf(name: string, instance?: string): Signal<string | null>;

  /**
   * Reads which tab group holds one of the part's documents, such as to know
   * which of its documents a tab-row command acts on. The signal holds the
   * group's id, the same `tabGroup` that the tab-row commands of that group
   * get in their arguments, and `null` while the document is not open, as
   * before the part opens it or after it closes. It follows the document as
   * the person or the part moves it to another group, and as groups split,
   * merge or are restored. Once the part deactivates, a new call reads
   * `null`.
   *
   * @param name The document's name.
   * @param instance Which instance of the document.
   * @returns A signal of the group's id, or of `null` while no group holds
   * the document.
   * @throws Error synchronously when the document belongs to another module
   * or is not declared, or the instance is blank.
   * @example
   * ```ts
   * import { type Signal, computed } from "@angular/core";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function inGroup(context: IWindowPartContext, note: string, tabGroup: string): Signal<boolean> {
   *   const group = context.documentGroupOf("notes.note", note);
   *   return computed(() => group() === tabGroup);
   * }
   * ```
   */
  documentGroupOf(name: string, instance: string): Signal<string | null>;

  /**
   * Listens for the person closing an instance's tab, such as to end its
   * terminal. It hears only the person's close: never the part's own
   * {@link closeView}, the saved tabs closed at the end of activation, the
   * part deactivating or the window going away. The part's deactivation
   * removes the listener; an error it throws is reported and the other
   * listeners still hear. A close the person makes while no listener of
   * the view is registered, such as while the part is inactive or
   * reactivating, waits: the part's next activation leaves that tab closed
   * even when it reopens the instance with {@link openView}, and the view's
   * listeners hear the close when that activation ends.
   *
   * @param name The view's name.
   * @param listener Called with the instance whose tab closed.
   * @returns A function that removes the listener.
   * @throws Error synchronously when the view belongs to another module or
   * is not a registered view with instances.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function endClosedTerminals(context: IWindowPartContext, end: (id: string) => void): () => void {
   *   return context.onViewClosed("terminal.session", end);
   * }
   * ```
   */
  onViewClosed(name: string, listener: (instance: string) => void): () => void;

  /**
   * Adds a place a view or a document shows, such as a list's item, a pane's
   * page or a line of a file, to Back and Forward, after the entry the person
   * is on: the same history as the documents shown in the middle, whose
   * entries ahead it drops and whose 50-entry limit it shares. A place equal
   * to the entry the person is on is ignored, so a view can record each place
   * it shows, including one it shows because Back or Forward reached it. While
   * the part is inactive, the call does nothing.
   *
   * A document records only jumps, such as a link followed or a search result
   * opened, and not scrolling: once for each jump, right before it moves, so
   * that the window can first ask {@link IDocumentPlacesOptions.currentPlace}
   * where Back returns to. For a jump to another document, open it and record
   * its place in the same turn. A place near the entry the person is on takes
   * that entry's place, and one of a document that is neither open nor in the
   * history is ignored. When the open itself may wait, as while window parts
   * activate or the document's tab moves between windows, record the place once
   * the document shows.
   *
   * @param name The view's or document's name, the module's.
   * @param place The place, a string the module chooses that is not blank,
   * such as an item's id or a page's address; the same name, instance and
   * place make the same place.
   * @param instance The instance, given for a document and for a view with
   * instances, and left out for a view without.
   * @throws Error synchronously when the view or document belongs to another
   * module, the view is not registered or the document not declared, it gets
   * an instance it doesn't have or lacks one it has, or the place or instance
   * is blank.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function showNote(context: IWindowPartContext, id: string): void {
   *   context.recordPlace("notes.list", id);
   * }
   *
   * export function followLink(context: IWindowPartContext, note: string, title: string, heading: string): void {
   *   context.openDocument("notes.note", note, title);
   *   context.recordPlace("notes.note", heading, note);
   * }
   * ```
   */
  recordPlace(name: string, place: string, instance?: string): void;

  /**
   * Takes a place the module no longer has out of Back and Forward, such as
   * a deleted item. While the part is inactive, the call does nothing; when
   * the part deactivates, the window drops its views' places and keeps its
   * documents' tabs in place of their places.
   *
   * @param name The view's or document's name, the module's.
   * @param place The place, as {@link recordPlace} gave it.
   * @param instance The instance, as {@link recordPlace} gave it.
   * @throws Error synchronously as {@link recordPlace} does.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function deleteNote(context: IWindowPartContext, id: string): void {
   *   context.forgetPlace("notes.list", id);
   * }
   * ```
   */
  forgetPlace(name: string, place: string, instance?: string): void;

  /**
   * Listens for Back or Forward reaching one of a view's or a document's
   * places. The window shows the view or document first, the instance's tab
   * or the view in its dock, and then calls each listener with the place to
   * show. Back and Forward skip a view's place without a listener or whose
   * instance's tab is closed; they open a closed document again, as a
   * preview when Preview tabs is on, and a document's place without a
   * listener is its tab alone.
   *
   * The window calls a document's listener at once, also when the document
   * was just opened and its content still loads: the module waits for its
   * content and shows only the place it was asked for last, and none once the
   * person moved on in the document. A listener that returns false, or a
   * promise of it, says the document no longer has the place: the window
   * drops it and goes on the same way, unless the person went elsewhere
   * meanwhile. An answer no longer counts once the same place was asked for
   * or recorded again, or taken out with {@link forgetPlace}. Any other
   * answer, and any answer for a view's place, means nothing.
   *
   * @param name The view's or document's name, the module's.
   * @param listener Called with the place and the instance it was recorded
   * for, or null for a view without instances.
   * @param options For a document, where the person is in it and which of its
   * places count as one; not used for a view.
   * @returns A function that removes the listener.
   * @throws Error synchronously when the view or document belongs to another
   * module, the view is not registered or the document not declared.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function followHistory(context: IWindowPartContext, show: (id: string) => void): () => void {
   *   return context.onPlaceShown("notes.list", show);
   * }
   *
   * export function followLines(context: IWindowPartContext, show: (note: string | null, line: number) => Promise<boolean>, lineOf: (note: string) => number | undefined): () => void {
   *   return context.onPlaceShown("notes.note", (place, instance) => show(instance, Number(place)), {
   *     currentPlace: instance => lineOf(instance)?.toString(),
   *     isNear: (place, other) => Math.abs(Number(place) - Number(other)) < 10
   *   });
   * }
   * ```
   */
  onPlaceShown(name: string, listener: (place: string, instance: string | null) => unknown, options?: IDocumentPlacesOptions): () => void;

  /**
   * Shows a view or document in a large modal dialog. One already open in a
   * tab moves into the dialog and returns when it closes.
   *
   * @param name The view's or document's name, the module's, a
   * dependency's or the shell's.
   * @param options The document's instance and the dialog's title.
   * @returns A promise that settles when the dialog closes; it rejects when
   * the name belongs to another module, another dialog is open, the runtime
   * is starting again, or no such view or document is registered.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function showNote(context: IWindowPartContext, note: string): Promise<void> {
   *   return context.showInDialogAsync("notes.note", { instance: note, title: "Note" });
   * }
   * ```
   */
  showInDialogAsync(name: string, options?: IViewDialogOptions): Promise<void>;

  /**
   * Opens a palette just under the window row, centred across the window, as
   * the command search opens: the part's component, created with its
   * {@link WindowPartTokens}, with `shown` true, `activeDocument` false and a
   * content padding of its own. The window shows one palette at a time.
   *
   * @param load Loads the palette's component.
   * @returns The palette, or null when the window shows no window row,
   * another palette, the command search's included, is open, or the part was
   * withdrawn while the component loaded, in which case it is never created.
   * @throws Error asynchronously, rejecting the promise, with what `load`
   * rejects with, or with what the component throws as it is created; no
   * palette is left open.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function findAsync(context: IWindowPartContext): Promise<boolean> {
   *   const palette = await context.openBelowWindowRowAsync(() => import("./find.component.js").then(t => t.FindComponent));
   *   await palette?.closed;
   *   return palette !== null;
   * }
   * ```
   */
  openBelowWindowRowAsync<T>(load: () => Promise<Type<T>>): Promise<IWindowPalette<T> | null>;

  /**
   * Opens a small modal dialog with the part's own component, whose template
   * is the kit's `nol-dialog`, for a question that {@link confirmAsync} can't
   * ask, such as one with choices. A component of the module that already
   * shows opens its dialogs with the kit's `DialogService`; this is for a
   * command, which has none. The component gets no {@link WindowPartTokens}.
   *
   * @param load Loads the dialog's component.
   * @param initialFocus The selector of the element in the dialog that gets
   * the focus; its close button when left out.
   * @returns The dialog, or null when the part was withdrawn while the
   * component loaded, in which case it is never created.
   * @throws Error asynchronously, rejecting the promise, with what `load`
   * rejects with, or with what the component throws as it is created.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function exportAsync(context: IWindowPartContext): Promise<void> {
   *   const dialog = await context.openDialogAsync(() => import("./export-dialog.component.js").then(t => t.ExportDialogComponent), ".notes-export-cancel");
   *   dialog?.componentRef?.instance.answered.subscribe(() => dialog.close());
   * }
   * ```
   */
  openDialogAsync<T>(load: () => Promise<Type<T>>, initialFocus?: string): Promise<IWindowDialog<T> | null>;

  /**
   * Asks the person to confirm what they are about to do, in a dialog with a
   * button that confirms and Cancel, which has the focus. The window asks one
   * question of the modules at a time.
   *
   * @param question What the dialog asks.
   * @returns True once the person confirms; false when they cancel, press
   * Escape or close the dialog, while another module question is open, and
   * when the part is withdrawn, which closes the dialog.
   * @example
   * ```ts
   * import { Confirmation, type IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function deleteNoteAsync(context: IWindowPartContext, title: string): Promise<void> {
   *   if (await context.confirmAsync(new Confirmation("Delete this note?", `${title} is deleted for good.`, "Delete the note", true)))
   *     await context.runCommandAsync("notes.delete");
   * }
   * ```
   */
  confirmAsync(question: Confirmation): Promise<boolean>;

  /**
   * Writes a message to the main process's log under the module's id. The
   * message holds no secrets and no unnecessary personal or project data.
   *
   * @param message The message.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function logSkipped(context: IWindowPartContext, count: number): void {
   *   context.log(`Skipped ${count} notes that could not be read.`);
   * }
   * ```
   */
  log(message: string): void;

  /**
   * Opens a link the one way every module does. An http or https link opens
   * in the in-app browser a part registered with
   * {@link IWindowPartContext.registerInAppBrowser} when the options' place
   * says so or, with no place, where that browser places it by the options'
   * gesture; otherwise, and when the in-app browser fails, the system is asked
   * to open it in its own application, such as the person's browser, as it is
   * for a mailto link.
   * Noldova Desktop Sample checks each link first and never asks the person: it
   * opens only well-formed http, https and mailto links without credentials, of
   * at most 32768 characters, in their normalized form, and refuses any
   * other. A click on a link in the window's
   * content opens it the same way, with the click's gesture, unless the part
   * handled the click itself.
   *
   * @param url The link to open.
   * @param options How the person opened it, or where it opens.
   * @returns A promise that settles once the in-app browser or the system has
   * taken the link; it rejects when Noldova Desktop Sample refuses the link or
   * the system cannot open it. After the part is withdrawn, it settles at
   * once without checking the link and opens nothing.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   * import type { LinkOpenEvent } from "@noldova/ui.components.angular";
   *
   * export function openLink(context: IWindowPartContext, opened: LinkOpenEvent): Promise<void> {
   *   return context.openLinkAsync(opened.url, { gesture: opened.gesture });
   * }
   * ```
   */
  openLinkAsync(url: string, options?: ILinkOpenOptions): Promise<void>;

  /**
   * Shows a web link's menu at the pointer, which offers to open the link in
   * the app, while a part is the in-app browser, and in the person's
   * browser, and cancels the event's default. It shows nothing for a link that
   * isn't http or https, and leaves that event's default alone. A right-click
   * on a link in the window's content shows it the same way, unless the part
   * handled the event itself.
   *
   * @param url The link the person asked the menu of.
   * @param event The right-click, which places the menu.
   * After the part is withdrawn, it shows nothing.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   * import type { LinkMenuEvent } from "@noldova/ui.components.angular";
   *
   * export function showLinkMenu(context: IWindowPartContext, asked: LinkMenuEvent): void {
   *   context.showLinkMenu(asked.url, asked.event);
   * }
   * ```
   */
  showLinkMenu(url: string, event: MouseEvent): void;

  /**
   * Makes the part the in-app browser, which then opens the http and https
   * links every module opens with {@link IWindowPartContext.openLinkAsync},
   * wherever it places them. One part at a time is the in-app browser; until
   * it registers, and once it unregisters or is withdrawn, every link opens
   * in the system's browser.
   *
   * @param browser Where links open, and how to open one in the app.
   * @returns A function that unregisters the browser.
   * @throws {@link InAppBrowserTakenException} when another part is already
   * the in-app browser. After the part is withdrawn, it registers nothing and
   * returns a function that does nothing.
   * @example
   * ```ts
   * import { LinkGesture, LinkPlace, type IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function registerBrowser(context: IWindowPartContext, openPageAsync: (url: string) => Promise<void>): () => void {
   *   return context.registerInAppBrowser({
   *     placeFor: (_url, gesture) => gesture === LinkGesture.Plain ? LinkPlace.InApp : LinkPlace.System,
   *     openAsync: openPageAsync
   *   });
   * }
   * ```
   */
  registerInAppBrowser(browser: IInAppBrowser): () => void;

  /**
   * Shows a file or a folder, selected in its parent folder, in the system's
   * file manager: File Explorer on Windows, the Finder on macOS, and the file
   * manager on Linux. It never opens or runs the file, never opens the folder
   * itself, and never asks first.
   *
   * The main process shows only an absolute path to an existing regular file
   * or folder, checked when the request arrives, or a link to one. It refuses
   * a missing or relative path, and on Windows any path that isn't on a drive,
   * such as a network or device path, before looking at it. It follows each
   * link in the path in turn, reading the link without looking at where it
   * leads, and refuses a path with a link to a network or device path before
   * looking at that path. On Windows a `..` drops the part before it by its
   * text first, as Windows does. The file manager is given the path the links
   * reach, with no link left in it, so it shows what was checked. A mapped
   * drive and a network mount on macOS and Linux can still reach another
   * machine. The check and the showing are two steps, so a file replaced
   * between them is shown as it is then. The part decides which files it
   * shows, such as the ones it saved itself.
   *
   * @param path The file's or folder's absolute path.
   * @returns A promise that settles once the request is handed to the system's
   * file manager; it rejects with a {@link FileNotShownException}, whose
   * `reason` says why, when the path is refused. After the part is withdrawn,
   * it settles at once without checking the path and shows nothing.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function showAttachment(context: IWindowPartContext, savedPath: string): Promise<void> {
   *   return context.showInFolderAsync(savedPath);
   * }
   * ```
   */
  showInFolderAsync(path: string): Promise<void>;

  /**
   * Opens a document or text file in the system's default app for its kind,
   * and never asks first. It never opens a program or a script.
   *
   * The main process checks the path as {@link showInFolderAsync} does, but
   * refuses a folder, and then the file's kind, by its name and by the name of
   * the file the path leads to: only a PDF (`.pdf`), an office or OpenDocument
   * file without macros (`.docx`, `.xlsx`, `.pptx`, `.rtf`, `.odt`, `.ods`,
   * `.odp`) and a plain text or data file (`.txt`, `.md`, `.markdown`, `.csv`,
   * `.tsv`, `.json`, `.log`, `.yaml`, `.yml`, `.xml`, `.toml`) open, case aside.
   * Every other file is refused, and so is a file marked executable, whatever
   * its name: on Linux always, and on macOS unless its drive stores no
   * permissions, such as an exFAT or FAT32 stick, where every file looks
   * executable. There the file's first bytes decide instead: a script that
   * starts with `#!` and a program for macOS, Linux or Windows are refused,
   * and so is a file that changes while it is checked. Once its links are followed, the path the file
   * is at, with its drive followed too, is checked again, so on Windows a mapped
   * drive that leads to a network path is refused; a network mount on macOS and
   * Linux can still reach another machine. The default app is given that
   * checked path, not the path as the part gave it. The check and the opening
   * are two steps, so a file replaced between them is opened as it is then. A
   * part shows a refused file in its folder with {@link showInFolderAsync}
   * instead.
   *
   * @param path The file's absolute path.
   * @returns A promise that settles once the system has taken the file; it
   * rejects with a {@link FileNotOpenedException}, whose `reason` says why,
   * when the file is refused or the system cannot open it. After the part is
   * withdrawn, it settles at once without checking the path and opens nothing.
   * @example
   * ```ts
   * import { FileNotOpenedException, type IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function openReportAsync(context: IWindowPartContext, path: string): Promise<void> {
   *   try {
   *     await context.openFileAsync(path);
   *   }
   *   catch (error) {
   *     if (!(error instanceof FileNotOpenedException))
   *       throw error;
   *     await context.showInFolderAsync(path);
   *   }
   * }
   * ```
   */
  openFileAsync(path: string): Promise<void>;

  /**
   * Asks the person to choose a folder, with the system's own folder chooser
   * attached to this window. The part gets the folder's path; it gets no other
   * access to the folder, which its runtime part reaches by that path.
   *
   * @param options The folder the chooser starts in; where the system starts
   * it by default, and also when that folder doesn't exist, without an error.
   * @returns A promise of the chosen folder's absolute path, or null when the
   * person cancels, the window closes while the chooser is open or the window
   * already shows a file or folder chooser or a save dialog. After the part is
   * withdrawn, it answers null at once without showing the chooser.
   * @throws {ArgumentException} Rejected when the folder is not an absolute
   * path on the window's platform or holds a control character.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function browseAsync(context: IWindowPartContext, shown: string): Promise<void> {
   *   const folder = await context.chooseFolderAsync({ folder: shown });
   *   if (folder !== null)
   *     await context.requestAsync("notes.openFolder", { folder });
   * }
   * ```
   */
  chooseFolderAsync(options?: IFolderChoiceOptions): Promise<string | null>;

  /**
   * Asks the person to choose one file, with the system's own file chooser
   * attached to this window. The part gets the file's path; it gets no other
   * access to the file, which its runtime part reaches by that path.
   *
   * @param options The extensions the person may pick and the folder the
   * chooser starts in; any file, from where the system starts, by default.
   * @returns A promise of the chosen file's absolute path, or null when the
   * person cancels, the window closes while the chooser is open, the window
   * already shows a file or folder chooser or a save dialog. After the part
   * is withdrawn, it answers null at once without showing the chooser.
   * @throws {ArgumentException} Rejected when the extensions are not 1 to 32
   * extensions of 1 to 16 letters and digits each, or the folder is not an
   * absolute path on the window's platform or holds a control character.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function chooseProgramAsync(context: IWindowPartContext): Promise<void> {
   *   const program = await context.chooseFilePathAsync({ extensions: ["exe", "cmd"] });
   *   if (program !== null)
   *     await context.requestAsync("tools.useProgram", { program });
   * }
   * ```
   */
  chooseFilePathAsync(options?: IFilePathChoiceOptions): Promise<string | null>;

  /**
   * Saves bytes to a file the person chooses, with the system's own save
   * dialog attached to this window, starting in the system's Downloads folder
   * with the name suggested, or where the system last was when that folder is
   * not found; the part never learns the chosen path.
   *
   * @param name The suggested file name, a plain name without a folder, such
   * as `photo.png`: no reserved Windows name such
   * as `CON`, no `\ / : * ? " < > |`, control or direction characters, no
   * dot or space at its end and at most 255 bytes in UTF-8.
   * @param bytes The file's contents, at most 512 MiB.
   * @returns A promise of what became of the file: saved, cancelled when the
   * person cancels or the window closes while the dialog is open, or failed
   * when the name or bytes are refused, the window already shows a file or
   * folder chooser or a save dialog, or the file cannot be written; a failed write
   * leaves an existing file as it was. After the part is withdrawn, it
   * answers cancelled at once without checking the name or bytes or showing
   * the dialog.
   * @example
   * ```ts
   * import { FileSaveOutcome, type IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function saveImageAsync(context: IWindowPartContext, bytes: Uint8Array): Promise<boolean> {
   *   return await context.saveFileAsync("photo.png", bytes) === FileSaveOutcome.Saved;
   * }
   * ```
   */
  saveFileAsync(name: string, bytes: Uint8Array): Promise<FileSaveOutcome>;

  /**
   * Lets the person pick files for the module with the system's own file
   * chooser attached to this window, and grants each picked regular file to
   * the module's runtime part for this page of the window. The part gets each
   * file's grant, name, media type and size, never its path; it passes a
   * grant to its runtime part, which should redeem it at once, when the
   * request arrives, and copy the file into its own store: a grant is used
   * once, and it ends when its lifetime runs out, when the part discards it
   * or is withdrawn, and when the window's page reloads or closes.
   *
   * @param options How long the grants live, ten minutes by default and at
   * most, and whether the person may pick more than one file.
   * @returns A promise of the granted files and, for each picked file that
   * isn't granted, such as a folder, a pipe or a device, a sentence naming it
   * and why. It answers none when the person cancels, the window closes while
   * the chooser is open, the window already shows a file or folder chooser or
   * a save dialog, or the page sending it is not the window's current page.
   * After the part is withdrawn, it answers none at once without showing the
   * chooser.
   * @throws {ArgumentOutOfRangeException} Rejected when the lifetime is not a
   * whole number of milliseconds from 1 to 600 000.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function attachAsync(context: IWindowPartContext): Promise<void> {
   *   const chosen = await context.chooseFilesAsync({ multiple: true });
   *   if (chosen.files.length > 0)
   *     await context.requestAsync("notes.attach", { grants: chosen.files.map(t => t.grant) });
   * }
   * ```
   */
  chooseFilesAsync(options?: IFileChoiceOptions): Promise<IssuedFileGrants>;

  /**
   * Grants files the person dropped or pasted on the module's pane to the
   * module's runtime part for this page of the window, as
   * {@link IWindowPartContext.chooseFilesAsync} grants picked ones. A file
   * with a path on disk, such as one dropped from the system's file manager,
   * is granted by that path, which the part never learns, and on Windows only
   * when it is on a drive, never a network or device path; a pasted file
   * without one, such as an image copied from a page, is staged by the main
   * process, at most 64 MiB in one call and 256 MiB staged in all, and its
   * copy is deleted when the grant ends.
   *
   * @param files The files of the drop's or paste's `DataTransfer`, at most
   * 256.
   * @param options How long the grants live, ten minutes by default and at
   * most.
   * @returns A promise of the granted files and, for each file that isn't
   * granted, a sentence naming it and why. It answers none for no files, a
   * page that is not the window's current page, and after the part is
   * withdrawn.
   * @throws {ArgumentOutOfRangeException} Rejected when the lifetime is not a
   * whole number of milliseconds from 1 to 600 000, or there are more than 256
   * files.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function dropAsync(context: IWindowPartContext, event: DragEvent): Promise<void> {
   *   event.preventDefault();
   *   const granted = await context.grantFilesAsync(Array.from(event.dataTransfer?.files ?? []));
   *   if (granted.files.length > 0)
   *     await context.requestAsync("notes.attach", { grants: granted.files.map(t => t.grant) });
   * }
   * ```
   */
  grantFilesAsync(files: readonly File[], options?: IFileGrantOptions): Promise<IssuedFileGrants>;

  /**
   * Ends grants the part holds and no longer needs, such as those of files
   * the person removed before the part sent them on. A grant the part does not
   * hold, or already discarded, is skipped; a redeemed grant has already ended.
   *
   * @param grants The grants to end.
   * @example
   * ```ts
   * import type { IssuedFileGrants, IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function cancel(context: IWindowPartContext, chosen: IssuedFileGrants): void {
   *   context.discardFileGrants(chosen.files.map(t => t.grant));
   * }
   * ```
   */
  discardFileGrants(grants: readonly string[]): void;

  /**
   * Turns the grant of a file the part's runtime part shared, with
   * `IRuntimeFiles.shareAsync`, into its address on the main process's own
   * scheme, `desktop-file://<grant>/`, which the page loads like any image
   * address, with no bytes passing as text. The part then holds the share as
   * it holds a grant: `discardFileGrants` ends it, and so does withdrawing the
   * part; a withdrawn part's share ends at once. The page's reload, the
   * window's close and the share's lifetime end it too. The main process serves
   * PNG, JPEG, GIF and WebP images as themselves and anything else as
   * `application/octet-stream`, never as a document.
   *
   * @param grant The share's grant, as the runtime part answered it.
   * @returns The address.
   * @throws ArgumentException synchronously when the grant is not 32
   * lowercase hexadecimal digits.
   * @example
   * ```ts
   * import { JsonReader } from "@noldova/context.json";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function showAsync(context: IWindowPartContext, image: HTMLImageElement): Promise<void> {
   *   const grant = JsonReader.fromValue(await context.requestAsync("notes.photo", null)).readString("grant");
   *   image.src = context.fileAddressOf(grant);
   * }
   * ```
   */
  fileAddressOf(grant: string): string;

  /**
   * Calls a method of the module's runtime part or a dependency's.
   *
   * When `signal` aborts while the request waits, the promise rejects at once
   * and the signal of the method's handler aborts, so a handler that follows it
   * stops its work; a result it still returns is dropped. A signal that aborted
   * before the call sends nothing, and one that aborts after the promise has
   * settled does nothing.
   *
   * @param method The method's name.
   * @param parameters The parameters.
   * @param signal Cancels the request when it aborts. Without one, the part
   * can't cancel the request, but it's still cancelled when the window's page
   * is replaced or the window closes.
   * @returns A promise of the method's result; it rejects when the method
   * belongs to neither the module nor a dependency, and with a
   * {@link RuntimeRequestException}, whose `code` and `details` say why, when
   * the runtime refuses or fails the request. Its `code` is `Cancelled` when
   * `signal` aborted.
   * @example
   * ```ts
   * import type { JsonValue } from "@noldova/context.json";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function listNotes(context: IWindowPartContext): Promise<JsonValue> {
   *   return context.requestAsync("notes.list", { limit: 50 });
   * }
   *
   * export function listNotesUntil(context: IWindowPartContext, closed: AbortSignal): Promise<JsonValue> {
   *   return context.requestAsync("notes.list", { limit: 50 }, closed);
   * }
   * ```
   */
  requestAsync(method: string, parameters: JsonValue, signal?: AbortSignal): Promise<JsonValue>;

  /**
   * Listens to an event of the module's runtime part or a dependency's.
   *
   * @param event The event's name.
   * @param listener Called with each payload of the event.
   * @returns A function that stops listening; deactivation stops it too.
   * @throws Error synchronously when the event belongs to neither the module
   * nor a dependency.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function followChanges(context: IWindowPartContext, refresh: () => void): () => void {
   *   return context.onEvent("notes.changed", () => refresh());
   * }
   * ```
   */
  onEvent(event: string, listener: (payload: JsonValue) => void): () => void;

  /**
   * Reads the application's value in effect of a setting of the module, a
   * dependency or the shell. `readSettingAsync` reads it for a scope object.
   *
   * @param name The setting's name.
   * @returns The value, or undefined while the window has not loaded the
   * settings or no such setting exists.
   * @throws Error synchronously when the setting belongs to another module.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function readsWrapped(context: IWindowPartContext): boolean {
   *   return context.readSetting("notes.wrapLines") === true;
   * }
   * ```
   */
  readSetting(name: string): JsonValue | undefined;

  /**
   * Asks the runtime for the value in effect of a setting of the module, a
   * dependency or the shell at a scope object: the value set for the
   * object, else for each enclosing object, else for the application, else
   * the default. A change at an enclosing scope or the application reaches
   * `onSettingChanged` with that scope, not with the object's, so a part
   * that shows the object reads it again. A setting the app fixes has the
   * app's value, and none counts as stored, also while one is.
   *
   * @param name The setting's name.
   * @param scope The scope object; the application when left out or null.
   * @returns A promise of the setting's name, the value in effect and
   * whether a value is stored for the object itself; it rejects when the
   * setting belongs to another module that is not a dependency, or the
   * runtime refuses the request, such as for a scope the setting does not
   * list.
   * @example
   * ```ts
   * import { QualifiedName, SettingScope } from "@noldova/desktop.protocol";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function isWrappedInProject(context: IWindowPartContext, project: string): Promise<boolean> {
   *   const entry = await context.readSettingAsync("notes.wrapLines", new SettingScope(QualifiedName.parse("notes.project"), project));
   *   return entry.value === true;
   * }
   * ```
   */
  readSettingAsync(name: string, scope?: SettingScope | null): Promise<SettingEntry>;

  /**
   * Changes a setting of the module. A value equal to the setting's default
   * resets it when it would otherwise take its default.
   *
   * While the app fixes the setting, in its `desktop.fixedSettings`, a valid
   * write succeeds and changes nothing: the app's value stays in effect,
   * what was stored stays stored, and `onSettingChanged` tells of nothing.
   *
   * @param name The setting's name.
   * @param value The value, which the setting's type accepts.
   * @param scope The setting scope to set it in; the application scope when
   * left out or null.
   * @returns A promise that settles once the runtime has stored it, or, for
   * a setting the app fixes, once it has taken the call; it
   * rejects when the setting belongs to another module or the runtime
   * refuses the value.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function wrapLines(context: IWindowPartContext, isWrapped: boolean): Promise<void> {
   *   return context.writeSettingAsync("notes.wrapLines", isWrapped);
   * }
   * ```
   */
  writeSettingAsync(name: string, value: JsonValue, scope?: SettingScope | null): Promise<void>;

  /**
   * Removes the stored value of a setting of the module, so it follows its
   * enclosing scopes and its default again.
   *
   * While the app fixes the setting, it succeeds and changes nothing: a
   * stored value stays stored, and is in effect again once the app no longer
   * fixes the setting.
   *
   * @param name The setting's name.
   * @param scope The setting scope to reset it in; the application scope
   * when left out or null.
   * @returns A promise that settles once the runtime has removed it, or, for
   * a setting the app fixes, once it has taken the call; it
   * rejects when the setting belongs to another module or the runtime
   * refuses the request.
   * @example
   * ```ts
   * import { QualifiedName, SettingScope } from "@noldova/desktop.protocol";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function resetForProject(context: IWindowPartContext, project: string): Promise<void> {
   *   return context.resetSettingAsync("notes.wrapLines", new SettingScope(QualifiedName.parse("notes.project"), project));
   * }
   * ```
   */
  resetSettingAsync(name: string, scope?: SettingScope | null): Promise<void>;

  /**
   * Listens to changes of a setting of the module, a dependency or the
   * shell, in any scope.
   *
   * @param name The setting's name.
   * @param listener Called with the value now in effect, the scope it
   * changed in, null for the application scope, and whether a value is
   * stored for that scope, false after a reset.
   * @returns A function that stops listening; deactivation stops it too.
   * @throws Error synchronously when the setting belongs to another module.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function followWrapping(context: IWindowPartContext, apply: (isWrapped: boolean) => void): () => void {
   *   return context.onSettingChanged("notes.wrapLines", (value, scope) => {
   *     if (scope === null)
   *       apply(value === true);
   *   });
   * }
   * ```
   */
  onSettingChanged(name: string, listener: (value: JsonValue, scope: SettingScope | null, isSet: boolean) => void): () => void;

  /**
   * Says whether a module the module optionally depends on is active in the
   * window now: active in the runtime and, when it has a window part, with
   * that part activated. A dependency's state is settled before the part
   * activates, so the part reads it here and follows its later changes with
   * {@link IWindowPartContext.onDependencyChanged}; in that listener, it
   * answers the state the listener was just given.
   *
   * @param moduleId The optional dependency's id.
   * @returns Whether that module is active in the window; false for a module
   * that isn't one of the module's optional dependencies, and once the part
   * deactivated.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function showsClock(context: IWindowPartContext): boolean {
   *   return context.isDependencyActive("clock");
   * }
   * ```
   */
  isDependencyActive(moduleId: string): boolean;

  /**
   * Listens for a module the module optionally depends on turning on or off
   * while the part stays active, such as across a restart of the runtime. The
   * part reaches an optional dependency's methods, events, commands and
   * settings like a required one's, and they fail while it is not active; it
   * reads the state at activation with
   * {@link IWindowPartContext.isDependencyActive}.
   *
   * @param listener Called with the optional dependency's id and whether it
   * is now active in the window: active in the runtime and, when it has a
   * window part, with that part activated; the window reports an error it
   * throws.
   * @returns A function that stops listening; deactivation stops it too.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function followClock(context: IWindowPartContext, show: (isShown: boolean) => void): () => void {
   *   show(context.isDependencyActive("clock"));
   *   return context.onDependencyChanged((moduleId, isActive) => {
   *     if (moduleId === "clock")
   *       show(isActive);
   *   });
   * }
   * ```
   */
  onDependencyChanged(listener: (moduleId: string, isActive: boolean) => void): () => void;
}

/**
 * The app's own microphone, as {@link IWindowPartContext.microphone} gives it.
 * A window part never gets the sound and can't start it: it says where its
 * button is, and the main process starts at a real click there. The sound goes
 * to the runtime part the app names when it is built.
 */
export interface IWindowMicrophone {
  /**
   * What it does now, for this window.
   */
  readonly state: Signal<MicrophoneState>;

  /**
   * How loud the sound is while it listens, from 0 to 1, and 0 otherwise.
   */
  readonly loudness: Signal<number>;

  /**
   * Tells the main process where the button that starts it is, and follows it
   * as it moves. The window has one such button, and a new one replaces the
   * one before. A click counts once the button has been in its place for a
   * second and is at most 64 pixels wide and high. A button that is hidden,
   * covered or partly out of sight has no place, and the second starts again
   * once it is back.
   *
   * @param button The button's element.
   * @returns A function that takes the button away again.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function offer(context: IWindowPartContext, button: HTMLElement): () => void {
   *   return context.microphone.placeButton(button);
   * }
   * ```
   */
  placeButton(button: HTMLElement): () => void;

  /**
   * Stops listening, from whichever window it was started.
   *
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function stop(context: IWindowPartContext): void {
   *   context.microphone.stop();
   * }
   * ```
   */
  stop(): void;
}

/**
 * A window part's secrets, as {@link IWindowPartContext.secrets} gives them:
 * a sign-in field saves a token the module's runtime part reads. Every call
 * goes to the runtime, which refuses it as `Unavailable` until the app's main
 * process has connected, and a value never comes back to the window.
 */
export interface IWindowSecrets {
  /**
   * Saves a value under one of the module's own names, replacing any value
   * saved there.
   *
   * @param name The name, `<module>.<member>`.
   * @param value The value, from 1 to 16,384 characters, with no lone surrogate.
   * @returns A promise that rejects with `WindowPartAccessException` when the
   * name is another module's, `ArgumentException` when the name or value is
   * not valid, and the runtime's failure when this machine has no keyring to
   * protect the value; nothing is saved then.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function signIn(context: IWindowPartContext, token: string): Promise<void> {
   *   return context.secrets.saveAsync("notes.syncToken", token);
   * }
   * ```
   */
  saveAsync(name: string, value: string): Promise<void>;

  /**
   * Removes the value saved under one of the module's own names, if any.
   *
   * @param name The name, `<module>.<member>`.
   * @returns A promise that rejects with `WindowPartAccessException` when the
   * name is another module's, and `ArgumentException` when it is not valid.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function signOut(context: IWindowPartContext): Promise<void> {
   *   return context.secrets.removeAsync("notes.syncToken");
   * }
   * ```
   */
  removeAsync(name: string): Promise<void>;

  /**
   * Says whether a value is saved under one of the module's own names on this
   * machine, without reading it.
   *
   * @param name The name, `<module>.<member>`.
   * @returns A promise of whether a value is saved; it rejects with
   * `WindowPartAccessException` when the name is another module's, and
   * `ArgumentException` when it is not valid.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function isSignedIn(context: IWindowPartContext): Promise<boolean> {
   *   return context.secrets.isSetAsync("notes.syncToken");
   * }
   * ```
   */
  isSetAsync(name: string): Promise<boolean>;
}

/**
 * How {@link IWindowWebViews.openAsync} opens a web view.
 */
export interface IWebViewOpenOptions {
  /**
   * The name the view's refused pages give it, such as "Notes' browser" in
   * "Notes' browser doesn't open https://example.com", up to 64 characters;
   * the pages say "This view" when left out.
   */
  readonly name?: string;

  /**
   * What the host does with the files the view's page downloads;
   * {@link WebViewDownloads.Refuse} when left out.
   * {@link IWebViewHandle.setDownloadsAsync} changes it later.
   */
  readonly downloads?: WebViewDownloads;

  /**
   * Whether a download the person didn't press for waits, as
   * `WebViewDownloadState.Waiting`, until {@link IWindowWebViews.allowDownloadAsync}
   * lets it start. One waits per view, and the view's next page cancels it.
   * While one waits, its file has no name a person could take for it. `false`
   * when left out: the page may then start three without a press.
   */
  readonly downloadsWait?: boolean;

  /**
   * Whether the module's runtime part decides over the view's downloads too,
   * with `IRuntimeWebViews.setDownloadsAsync`: until its first call, and again
   * once the runtime is gone, the view downloads nothing. `false` when left
   * out.
   */
  readonly downloadsNeedPermit?: boolean;

  /**
   * The key of the session the host keeps for the view across restarts: its
   * Back and Forward entries, its scroll position and the state of its form
   * fields. A key is 1 to 64 letters, digits, hyphens and underscores, and
   * each open view of a pane has its own, such as a browser tab's id. When a
   * session is kept under the key, {@link IWebViewHandle.navigateAsync} with
   * {@link IWebViewNavigateOptions.isOpening} restores it instead of loading
   * the given URL, which loads when the session's page may not open any more.
   * A navigation without it loads its own URL. Either URL loads on top of the
   * session's entries when its navigation counts as a press and the opening
   * one was made, so Back leads to them, and otherwise in place of the
   * session. The host drops the session when the view or its pane closes or
   * the profile is cleared; nothing is kept when left out.
   */
  readonly sessionKey?: string;

  /**
   * Whether the host watches the page's form fields while the view is open, so
   * a view opened later with {@link IWebViewOpenOptions.historyOf} can have
   * their text, but never that of a page with a password, a code or a card's
   * details. A view with a {@link IWebViewOpenOptions.sessionKey} always does;
   * `false` when left out.
   */
  readonly keepsFormText?: boolean;

  /**
   * The {@link IWebViewHandle.id} of a view of the module in the same profile,
   * whose history the new view starts with: its Back and Forward entries, its
   * place among them, its scroll position and, when that view keeps it, the
   * text of its form fields. An open view in the same window gives a copy. A
   * closed one that opened with
   * {@link IWebViewOpenOptions.keepsClosedHistory}, in any window, gives what
   * the host kept of it, once.
   * {@link IWebViewHandle.navigateAsync} with
   * {@link IWebViewNavigateOptions.isOpening} then loads that page instead of
   * the given URL, which loads when there is nothing to start with or the
   * page may not open. An open view stays as it is.
   */
  readonly historyOf?: string;

  /**
   * Whether the host drops the session it kept under
   * {@link IWebViewOpenOptions.sessionKey}, as for a tab that comes back with
   * its address alone: the view starts without the session, which never comes
   * back later, and what it shows from then on is kept under the key. The
   * opening navigation then loads its URL. Changes nothing without a key;
   * `false` when left out.
   */
  readonly startsFresh?: boolean;

  /**
   * Whether the host keeps the view's history once the view or its pane
   * closed, so a view opened later with {@link IWebViewOpenOptions.historyOf}
   * brings the closed page back, as a browser opens a closed tab again. It is
   * kept in memory only, for the module's last 25 closed views, and goes when
   * the profile is cleared, the runtime stops or the app ends. `false` when
   * left out.
   */
  readonly keepsClosedHistory?: boolean;

  /**
   * The address the view's first page loads from, when the module knows it. On
   * a site whose sound may start by itself, a video with sound then starts as
   * the page opens; without it, a view that shows gets a new engine page for
   * its first address there, which takes a moment longer. In a view whose tab
   * doesn't show yet, the video waits for the person's press. It loads nothing:
   * that is {@link IWebViewHandle.navigateAsync}'s.
   */
  readonly startAddress?: string;

  /**
   * Whether the view opens muted, such as one of a tab that was muted before it
   * slept or moved to another window. {@link IWebViewHandle.setMutedAsync} lets
   * it be heard. `false` when left out.
   */
  readonly startsMuted?: boolean;

  /**
   * Whether the person may open developer tools on the view's page: the page's
   * menu then offers Inspect, and {@link IWebViewHandle.openDeveloperToolsAsync}
   * opens them. `false` when left out.
   */
  readonly developerTools?: boolean;
}

/**
 * A window part's web views, as {@link IWindowPartContext.webViews} gives
 * them.
 */
export interface IWindowWebViews {
  /**
   * Opens a web view for one of the module's open views or documents, on the
   * module's own profile with that key. A pane holds up to 32 views, of which
   * one shows at a time; the module declares what its views' debugging calls
   * may do in `webViews.json`.
   *
   * @param pane The view or document, which the module owns and which is open.
   * @param profileKey The profile's key: a lowercase letter or digit followed
   * by up to 63 lowercase letters, digits and hyphens.
   * @param options How the view opens, such as the name its refused pages
   * give it.
   * @returns A promise of the view's handle, hidden until the part shows it;
   * it rejects when the pane belongs to another module, isn't declared or
   * isn't open, the module declares no `webViews.json`, the pane holds as
   * many views as it may or one open under the same session key, or a key
   * isn't valid.
   * @example
   * ```ts
   * import { QualifiedName, WebViewPane } from "@noldova/desktop.protocol";
   * import type { IWebViewHandle, IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function openPage(context: IWindowPartContext): Promise<IWebViewHandle> {
   *   return context.webViews.openAsync(new WebViewPane(QualifiedName.parse("browser.page"), "tab-1"), "workspace-1", { name: "Browser" });
   * }
   * ```
   */
  openAsync(pane: WebViewPane, profileKey: string, options?: IWebViewOpenOptions): Promise<IWebViewHandle>;

  /**
   * Calls a listener with each change of a download that one of the module's
   * views in this window started: its start, its progress, at most every
   * 250 ms, and each change of its state. A download goes on after its view
   * closes, and so do its calls.
   *
   * @param listener Called with the download as it is then.
   * @returns A function that stops the calls; the part's end stops them too.
   * @example
   * ```ts
   * import { WebViewDownloadState } from "@noldova/desktop.protocol";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function countCompleted(context: IWindowPartContext, count: () => void): () => void {
   *   return context.webViews.onDownload(download => {
   *     if (download.state === WebViewDownloadState.Completed)
   *       count();
   *   });
   * }
   * ```
   */
  onDownload(listener: (download: WebViewDownload) => void): () => void;

  /**
   * Reads every download the module's views in this window started since the
   * window opened, the ended ones too, in the order they started.
   *
   * @returns A promise of the downloads; none once the part has ended.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function hasUnfinished(context: IWindowPartContext): Promise<boolean> {
   *   return (await context.webViews.downloadsAsync()).some(t => t.isActive);
   * }
   * ```
   */
  downloadsAsync(): Promise<readonly WebViewDownload[]>;

  /**
   * Lets a download that waits for the person start, and asks where to save it
   * first when the view's choice is {@link WebViewDownloads.Ask}. Call it only
   * when the person said so.
   *
   * @param id The download's id.
   * @returns A promise of whether it was let start, as it isn't when it doesn't
   * wait, or the id isn't one of the module's downloads in this window.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function allow(context: IWindowPartContext, id: string): Promise<boolean> {
   *   return context.webViews.allowDownloadAsync(id);
   * }
   * ```
   */
  allowDownloadAsync(id: string): Promise<boolean>;

  /**
   * Pauses a download that is progressing.
   *
   * @param id The download's id.
   * @returns A promise of whether the host paused it, as it didn't when it isn't progressing,
   * or the id isn't one of the module's downloads in this window.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function pause(context: IWindowPartContext, id: string): Promise<boolean> {
   *   return context.webViews.pauseDownloadAsync(id);
   * }
   * ```
   */
  pauseDownloadAsync(id: string): Promise<boolean>;

  /**
   * Resumes a paused download, from where it stopped when its
   * {@link WebViewDownload.canResume} says so.
   *
   * @param id The download's id.
   * @returns A promise of whether the host resumed it, as it didn't when it isn't paused or can't resume,
   * or the id isn't one of the module's downloads in this window.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function resume(context: IWindowPartContext, id: string): Promise<boolean> {
   *   return context.webViews.resumeDownloadAsync(id);
   * }
   * ```
   */
  resumeDownloadAsync(id: string): Promise<boolean>;

  /**
   * Cancels a download that is progressing or paused, and leaves no file of it.
   *
   * @param id The download's id.
   * @returns A promise of whether the host cancelled it, as it didn't when it already ended,
   * or the id isn't one of the module's downloads in this window.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function cancel(context: IWindowPartContext, id: string): Promise<boolean> {
   *   return context.webViews.cancelDownloadAsync(id);
   * }
   * ```
   */
  cancelDownloadAsync(id: string): Promise<boolean>;

  /**
   * Opens a completed download in the app the system opens its type with. A
   * program is shown in its folder instead.
   *
   * @param id The download's id.
   * @returns A promise of whether the host opened it, as it didn't when it isn't completed or the file didn't open,
   * or the id isn't one of the module's downloads in this window.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function open(context: IWindowPartContext, id: string): Promise<boolean> {
   *   return context.webViews.openDownloadAsync(id);
   * }
   * ```
   */
  openDownloadAsync(id: string): Promise<boolean>;

  /**
   * Shows a completed download selected in the system's file manager, or one
   * that failed but whose file was kept, `WebViewDownloadFailure.Kept`.
   *
   * @param id The download's id.
   * @returns A promise of whether the host shown it, as it didn't when it isn't completed or the file is gone,
   * or the id isn't one of the module's downloads in this window.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function show(context: IWindowPartContext, id: string): Promise<boolean> {
   *   return context.webViews.showDownloadAsync(id);
   * }
   * ```
   */
  showDownloadAsync(id: string): Promise<boolean>;

  /**
   * Takes an ended download out of the module's list. Its file stays.
   *
   * @param id The download's id.
   * @returns A promise of whether it was taken out, as it isn't while it waits,
   * runs or is paused, or the id isn't one of the module's downloads in this
   * window.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function remove(context: IWindowPartContext, id: string): Promise<boolean> {
   *   return context.webViews.removeDownloadAsync(id);
   * }
   * ```
   */
  removeDownloadAsync(id: string): Promise<boolean>;

  /**
   * Reads what the person chose for the sites of a profile: each permission
   * they allowed or blocked. A site that isn't listed has to ask.
   *
   * @param profileKey The profile's key, as {@link IWindowWebViews.openAsync}
   * takes it.
   * @returns A promise of the choices; none once the part has ended, or when
   * the module's `webViews.json` declares no `permissions`.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export async function hasChoices(context: IWindowPartContext): Promise<boolean> {
   *   return (await context.webViews.permissionsAsync("workspace-1")).length > 0;
   * }
   * ```
   */
  permissionsAsync(profileKey: string): Promise<readonly WebViewSitePermission[]>;

  /**
   * Keeps what the person chose for a site, whether a page asked or not;
   * `Ask` forgets an earlier choice. A page sees it once it is loaded again.
   * For the camera and the microphone, `Ask` and `Block` also load the site's
   * pages that were let use it again, and the promise settles once it ended there.
   *
   * @param profileKey The profile's key.
   * @param choice The site, the permission and what the person chose.
   * @returns A promise of whether it is kept, also after a restart.
   * @example
   * ```ts
   * import { WebViewPermission, WebViewPermissionSetting, WebViewSitePermission } from "@noldova/desktop.protocol";
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function blockCameraAsync(context: IWindowPartContext, origin: string): Promise<boolean> {
   *   return context.webViews.setPermissionAsync("workspace-1", new WebViewSitePermission(origin, WebViewPermission.Camera, WebViewPermissionSetting.Block));
   * }
   * ```
   */
  setPermissionAsync(profileKey: string, choice: WebViewSitePermission): Promise<boolean>;

  /**
   * Forgets what the person chose for one site of a profile, or for all of
   * them, so they ask again. Pages that were let use the camera or the
   * microphone are loaded again, and the promise settles once it ended there.
   * Also forgets the choice to open a site whose certificate isn't trusted; when
   * there was one, the profile's connections close first, which ends its loads.
   *
   * @param profileKey The profile's key.
   * @param origin The site's exact origin; every site when omitted.
   * @returns A promise of whether it is forgotten, also after a restart.
   * @example
   * ```ts
   * import type { IWindowPartContext } from "@noldova/desktop.window";
   *
   * export function askAgainAsync(context: IWindowPartContext): Promise<boolean> {
   *   return context.webViews.clearPermissionsAsync("workspace-1", "https://example.com");
   * }
   * ```
   */
  clearPermissionsAsync(profileKey: string, origin?: string): Promise<boolean>;
}

/**
 * A command a window part registers: a named action with a title, an
 * optional icon and default key, and its handler.
 */
export declare class CommandContribution {
  /**
   * The command's name, `<module id>.<name>`.
   */
  public readonly name: string;

  /**
   * The title that menus, command search and Keyboard shortcuts show.
   */
  public readonly title: string;

  /**
   * The glyph shown beside the title, or null when it has none.
   */
  public readonly icon: string | null;

  /**
   * The key that runs it unless the person binds another, or null when it
   * has none.
   */
  public readonly defaultKey: KeyChord | null;

  /**
   * Runs the command with its arguments and resolves to its result.
   */
  public readonly runAsync: (commandArguments: JsonValue) => Promise<JsonValue>;

  /**
   * Tells whether the command is enabled for given arguments.
   */
  public readonly isEnabled: (commandArguments: JsonValue) => boolean;

  /**
   * Tells whether the command is checked for given arguments, or null when
   * it is never checked, so menus show no checkbox for it.
   */
  public readonly isChecked: ((commandArguments: JsonValue) => boolean) | null;

  /**
   * Tells whether the command applies to given arguments; a menu row whose
   * command does not apply is left out.
   */
  public readonly isApplicable: (commandArguments: JsonValue) => boolean;

  /**
   * Whether the command runs only with arguments, which a menu row gives it
   * and a key can't. Keyboard shortcuts and the search over its rows leave
   * such a command out, unless the person has given it a key.
   */
  public readonly needsArguments: boolean;

  /**
   * Creates the command.
   *
   * @param name The command's name, `<module id>.<name>`.
   * @param title The title, not blank.
   * @param icon The glyph, not blank, or null.
   * @param defaultKey The default key, such as `Mod+Alt+N`, with Mod, Ctrl
   * or Alt or as a function key, and not one editing or the operating
   * system owns; or null.
   * @param runAsync Runs the command with its arguments, null when run
   * without, and resolves to its result.
   * @param isEnabled Whether it is enabled for given arguments; always when
   * left out.
   * @param isChecked Whether it is checked for given arguments; never
   * checked when left out or null.
   * @param isApplicable Whether it applies to given arguments; always when
   * left out.
   * @param needsArguments Whether it runs only with arguments, so Keyboard
   * shortcuts offers no key for it; false when left out. A command that only
   * doesn't apply right now leaves it out.
   * @throws ArgumentException synchronously when the name is not
   * `<module id>.<name>`, the title or icon is blank, or the default key is
   * not a valid default key.
   * @example
   * ```ts
   * import { CommandContribution } from "@noldova/desktop.window";
   *
   * let isWrapped: boolean = false;
   *
   * export const wrap: CommandContribution = new CommandContribution("notes.toggleWrap", "Wrap lines", "wrap", "Mod+Alt+W",
   *   () => {
   *     isWrapped = !isWrapped;
   *     return Promise.resolve(isWrapped);
   *   },
   *   () => true,
   *   () => isWrapped,
   *   commandArguments => commandArguments === null);
   * ```
   * @example
   * ```ts
   * import { CommandContribution } from "@noldova/desktop.window";
   *
   * export const openNote: CommandContribution = new CommandContribution("notes.openNote", "Open note", null, null,
   *   commandArguments => Promise.resolve(commandArguments),
   *   commandArguments => commandArguments !== null,
   *   null,
   *   commandArguments => commandArguments !== null,
   *   true);
   * ```
   * @example
   * ```ts
   * import { CommandContribution } from "@noldova/desktop.window";
   *
   * export const refresh: CommandContribution = new CommandContribution("notes.refresh", "Refresh notes", null, null, () => Promise.resolve(null));
   * ```
   */
  public constructor(
    name: string,
    title: string,
    icon: string | null,
    defaultKey: string | null,
    runAsync: (commandArguments: JsonValue) => Promise<JsonValue>,
    isEnabled?: (commandArguments: JsonValue) => boolean,
    isChecked?: ((commandArguments: JsonValue) => boolean) | null,
    isApplicable?: (commandArguments: JsonValue) => boolean,
    needsArguments?: boolean);
}

/**
 * The padding choice of the page a tab shows, which the page's component
 * injects with {@link WindowPartTokens.contentPadding} to override its
 * declaration and its module for as long as it is shown.
 */
export declare class ContentPaddingRef {
  /**
   * The page's own choice, or null while it leaves the padding to its
   * declaration and its module.
   */
  public readonly value: Signal<ContentPadding | null>;

  /**
   * Sets the page's padding until it is set again or reset.
   *
   * @param padding The padding the page wants.
   * @example
   * ```ts
   * import { Component, inject } from "@angular/core";
   * import { ContentPadding, WindowPartTokens } from "@noldova/desktop.window";
   *
   * @Component({ selector: "nol-terminal-page", template: "<div class=\"terminal\"></div>" })
   * export class TerminalPageComponent {
   *   public constructor() {
   *     inject(WindowPartTokens.contentPadding).set(ContentPadding.None);
   *   }
   * }
   * ```
   */
  public set(padding: ContentPadding): void;

  /**
   * Drops the page's choice, so its declaration and its module decide again.
   *
   * @example
   * ```ts
   * import { Component, inject } from "@angular/core";
   * import { ContentPadding, type ContentPaddingRef, WindowPartTokens } from "@noldova/desktop.window";
   *
   * @Component({
   *   selector: "nol-notes-preview",
   *   template: "<button type=\"button\" (click)=\"showFullWidth()\">Full width</button><button type=\"button\" (click)=\"showDefault()\">Default</button>"
   * })
   * export class NotesPreviewComponent {
   *   private readonly padding: ContentPaddingRef = inject(WindowPartTokens.contentPadding);
   *
   *   protected showFullWidth(): void {
   *     this.padding.set(ContentPadding.None);
   *   }
   *
   *   protected showDefault(): void {
   *     this.padding.reset();
   *   }
   * }
   * ```
   */
  public reset(): void;
}

/**
 * A document a window part registers: its name and the component its tabs
 * show.
 */
export declare class DocumentContribution {
  /**
   * The document's name, `<module id>.<name>`.
   */
  public readonly name: string;

  /**
   * Loads the component the document's tabs show.
   */
  public readonly loadComponent: () => Promise<Type<unknown>>;

  /**
   * The padding the document declares, or null when its module decides.
   */
  public readonly padding: ContentPadding | null;

  /**
   * The menu place whose rows show as icon buttons in the tab row of every
   * group that holds one of the document's tabs, as
   * {@link IDocumentContributionOptions.tabRowPlace} describes it, or null.
   */
  public readonly tabRowPlace: string | null;

  /**
   * Whether a person can rename the document's tabs in place, as
   * {@link IDocumentContributionOptions.isRenamable} describes it.
   */
  public readonly isRenamable: boolean;

  /**
   * Whether the document's tabs show a status dot for their work in place
   * of the spinner and the waiting hand, as
   * {@link IDocumentContributionOptions.showsWorkDot} describes it.
   */
  public readonly showsWorkDot: boolean;

  /**
   * Whether the document draws the window's row, as
   * {@link IDocumentContributionOptions.drawsWindowRow} describes it.
   */
  public readonly drawsWindowRow: boolean;

  /**
   * The width, in rem, the document would like the document area to have,
   * as {@link IDocumentContributionOptions.preferredWidth} describes it, or
   * null.
   */
  public readonly preferredWidth: number | null;

  /**
   * The check for each tab's initial data, as
   * {@link IDocumentContributionOptions.whenReady} describes it, or null.
   */
  public readonly whenReady: ((instance: string | undefined) => void | Promise<void>) | null;

  /**
   * Loads the component the empty document group shows while no document is
   * open, as {@link IDocumentContributionOptions.loadWhenNone} describes it,
   * or null.
   */
  public readonly loadWhenNone: (() => Promise<Type<unknown>>) | null;

  /**
   * Creates the document's contribution.
   *
   * @param name The document's name, `<module id>.<name>`.
   * @param loadComponent Loads the component the document shows, which a
   * part loads lazily so activation stays light.
   * @param padding The padding of its page; left out, its module decides.
   * @param options What the document declares besides its component and
   * padding; nothing when left out.
   * @throws ArgumentException synchronously when the name, or the
   * options' tab-row place, is not `<module id>.<name>`, or the options'
   * preferred width is not a finite number greater than 0.
   * @example
   * ```ts
   * import { Component } from "@angular/core";
   * import { ContentPadding, DocumentContribution } from "@noldova/desktop.window";
   *
   * @Component({ selector: "nol-editor-file", template: "<div class=\"code\"></div>" })
   * export class FileEditorComponent {
   * }
   *
   * export const editor: DocumentContribution = new DocumentContribution("editor.file", () => Promise.resolve(FileEditorComponent), ContentPadding.None);
   * ```
   */
  public constructor(name: string, loadComponent: () => Promise<Type<unknown>>, padding?: ContentPadding, options?: IDocumentContributionOptions);
}

/**
 * A search source's answer to a query: the matches it lists and how many it
 * found.
 */
export declare class SearchAnswer {
  /**
   * The matches the source lists, the best first.
   */
  public readonly results: readonly SearchResult[];

  /**
   * How many matches the source found, which may be more than it lists.
   */
  public readonly total: number;

  /**
   * Whether the source stopped counting at {@link SearchAnswer.total}, so it
   * found at least that many; the search shows the count with a `+`.
   */
  public readonly isCapped: boolean;

  /**
   * Creates a source's answer to a query.
   *
   * @param results The matches the source lists, the best first.
   * @param total How many matches it found; left out, as many as it lists.
   * @param isCapped Whether it stopped counting at the total, so there may be
   * more; false when left out.
   * @throws ArgumentOutOfRangeException synchronously when the total is not a
   * whole number or is fewer than the results.
   * @example
   * ```ts
   * import { SearchAnswer, type SearchResult } from "@noldova/desktop.window";
   *
   * export function answerOf(results: readonly SearchResult[], found: number): SearchAnswer {
   *   return new SearchAnswer(results.slice(0, 20), found);
   * }
   * ```
   * @example
   * ```ts
   * import { SearchAnswer, type SearchResult } from "@noldova/desktop.window";
   *
   * export function cappedAnswerOf(results: readonly SearchResult[], counted: number, limit: number): SearchAnswer {
   *   return new SearchAnswer(results.slice(0, 20), Math.min(counted, limit), counted >= limit);
   * }
   * ```
   */
  public constructor(results: readonly SearchResult[], total?: number, isCapped?: boolean);
}

/**
 * A row of the window's search: a result a source found, with the matched
 * ranges it marks and how to open it.
 */
export declare class SearchResult {
  /**
   * The result's id, unique within its source.
   */
  public readonly id: string;

  /**
   * The result's title.
   */
  public readonly title: string;

  /**
   * The muted text after the title, or empty.
   */
  public readonly detail: string;

  /**
   * Opens the result, which the search calls after it closes.
   */
  public readonly openAsync: () => Promise<void>;

  /**
   * The part of the title that matched the query, or null.
   */
  public readonly titleMatch: TextRange | null;

  /**
   * The part of the detail that matched the query, or null.
   */
  public readonly detailMatch: TextRange | null;

  /**
   * The key the row shows, such as `Ctrl+N`, or null.
   */
  public readonly keyLabel: string | null;

  /**
   * Creates a row of the search.
   *
   * @param id The result's id, unique within its source.
   * @param title The result's title.
   * @param detail The muted text after the title, or empty.
   * @param openAsync Opens the result.
   * @param titleMatch The part of the title that matched, or null.
   * @param detailMatch The part of the detail that matched, or null.
   * @param keyLabel The key the row shows, or null.
   * @throws ArgumentException synchronously when the id, the title or the key
   * label is empty or only white space.
   * @throws ArgumentOutOfRangeException synchronously when a matched range
   * runs past the end of its text.
   * @example
   * ```ts
   * import { SearchResult, TextRange } from "@noldova/desktop.window";
   *
   * export const result: SearchResult = new SearchResult("42", "Terminal tab freezes", "desktop", () => Promise.resolve(), new TextRange(0, 4));
   * ```
   */
  public constructor(id: string, title: string, detail: string, openAsync: () => Promise<void>, titleMatch?: TextRange | null, detailMatch?: TextRange | null,
    keyLabel?: string | null);
}

/**
 * A search source a window part registers: its names in the search, the
 * glyph of its rows, and the calls that give its recent items and matches.
 */
export declare class SearchSourceContribution {
  /**
   * The source's name, `<module id>.<name>`.
   */
  public readonly name: string;

  /**
   * The label of the source's filter, such as `Messages`.
   */
  public readonly label: string;

  /**
   * The source's name in the search field's placeholder, such as `messages`.
   */
  public readonly placeholderName: string;

  /**
   * The heading of the source's group while the person types, such as
   * `In messages`.
   */
  public readonly heading: string;

  /**
   * The heading of the source's group before the person types, such as
   * `Recent chats`, or null when the source has no recent items.
   */
  public readonly recentHeading: string | null;

  /**
   * The Material Symbols glyph the source's rows show.
   */
  public readonly icon: string;

  /**
   * Resolves to the source's recent items, the most recent first.
   */
  public readonly recentAsync: (signal: AbortSignal) => Promise<readonly SearchResult[]>;

  /**
   * Resolves to the source's matches. A leading space preserves the query
   * as typed, including trailing spaces. Otherwise the query is trimmed.
   * Modules receive neither blank queries nor commands-only searches.
   */
  public readonly searchAsync: (query: string, signal: AbortSignal) => Promise<SearchAnswer>;

  /**
   * Creates a search source.
   *
   * @param name The source's name, `<module id>.<name>`.
   * @param label The label of its filter.
   * @param placeholderName Its name in the field's placeholder.
   * @param heading Its group's heading while the person types.
   * @param recentHeading Its group's heading before the person types, or null.
   * @param icon The Material Symbols glyph its rows show.
   * @param recentAsync Resolves to its recent items; the signal aborts when
   * the palette closes.
   * @param searchAsync Resolves to its matches; the signal aborts when the
   * query changes or the palette closes.
   * @throws ArgumentException synchronously when the name is not
   * `<module id>.<name>`, or a label, a heading or the icon is empty or only
   * white space.
   * @example
   * ```ts
   * import { SearchAnswer, SearchSourceContribution } from "@noldova/desktop.window";
   *
   * export const notes: SearchSourceContribution = new SearchSourceContribution("notes.notes", "Notes", "notes", "Notes", "Recent notes", "description",
   *   () => Promise.resolve([]), () => Promise.resolve(new SearchAnswer([])));
   * ```
   */
  public constructor(name: string, label: string, placeholderName: string, heading: string, recentHeading: string | null, icon: string,
    recentAsync: (signal: AbortSignal) => Promise<readonly SearchResult[]>, searchAsync: (query: string, signal: AbortSignal) => Promise<SearchAnswer>);
}

/**
 * A range of characters in a text, such as the part of a title that matched
 * the query.
 */
export declare class TextRange {
  /**
   * The index of the range's first character.
   */
  public readonly start: number;

  /**
   * How many characters the range holds.
   */
  public readonly length: number;

  /**
   * The index just after the range's last character.
   */
  public get end(): number;

  /**
   * Creates a range of characters in a text.
   *
   * @param start The index of its first character, 0 or more.
   * @param length How many characters it holds, 1 or more.
   * @throws ArgumentOutOfRangeException synchronously when the start or the
   * length is not a whole number in range.
   * @example
   * ```ts
   * import { TextRange } from "@noldova/desktop.window";
   *
   * export const match: TextRange = new TextRange(4, 4);
   * ```
   */
  public constructor(start: number, length: number);
}

/**
 * A placeholder a window part registers: its name and the component the
 * documents area shows while no document is open.
 */
export declare class PlaceholderContribution {
  /**
   * The placeholder's name, `<module id>.<name>`.
   */
  public readonly name: string;

  /**
   * Loads the component the placeholder shows.
   */
  public readonly loadComponent: () => Promise<Type<unknown>>;

  /**
   * The padding the placeholder declares, or null when its module decides.
   */
  public readonly padding: ContentPadding | null;

  /**
   * Creates the placeholder's contribution.
   *
   * @param name The placeholder's name, `<module id>.<name>`.
   * @param loadComponent Loads the component the placeholder shows, which a
   * part loads lazily so activation stays light.
   * @param padding The padding of its page; left out, its module decides.
   * @throws ArgumentException synchronously when the name is not
   * `<module id>.<name>`.
   * @example
   * ```ts
   * import { Component } from "@angular/core";
   * import { PlaceholderContribution } from "@noldova/desktop.window";
   *
   * @Component({ selector: "nol-chat-start", template: "<button type=\"button\">Start a chat</button>" })
   * export class ChatStartComponent {
   * }
   *
   * export const start: PlaceholderContribution = new PlaceholderContribution("chat.start", () => Promise.resolve(ChatStartComponent));
   * ```
   */
  public constructor(name: string, loadComponent: () => Promise<Type<unknown>>, padding?: ContentPadding);
}

/**
 * A Settings page of a module's own, which shows the module's component in
 * Settings' content column under the page's title.
 */
export declare class SettingsPageContribution {
  /**
   * The page's name, `<module id>.<name>`, which the module's
   * `settings.json` gives with the page's title.
   */
  public readonly name: string;

  /**
   * Loads the component the page shows.
   */
  public readonly loadComponent: () => Promise<Type<unknown>>;

  /**
   * Creates the page's contribution.
   *
   * @param name The page's name, `<module id>.<name>`.
   * @param loadComponent Loads the component the page shows, which a part
   * loads lazily so activation stays light; the component injects
   * `WindowPartTokens.context` for its part's context, draws its own
   * sections, and is destroyed when the person leaves the page.
   * @throws ArgumentException synchronously when the name is not
   * `<module id>.<name>`.
   * @example
   * ```ts
   * import { Component } from "@angular/core";
   * import { SettingsPageContribution } from "@noldova/desktop.window";
   *
   * @Component({ selector: "nol-git-github-account", template: "<section class=\"nol-settings-group\"></section>" })
   * export class AccountComponent {
   * }
   *
   * export const account: SettingsPageContribution = new SettingsPageContribution("git-github.account", () => Promise.resolve(AccountComponent));
   * ```
   */
  public constructor(name: string, loadComponent: () => Promise<Type<unknown>>);
}

/**
 * A row a module's own Settings page draws, which it gives Settings search
 * with `IWindowPartContext.setSettingsRows`.
 */
export declare class SettingsRow {
  /**
   * The row's id, `<module id>.<name>`, unique on its page, which the row's
   * element carries as `data-setting`.
   */
  public readonly id: string;

  /**
   * The row's title, as the page shows it.
   */
  public readonly title: string;

  /**
   * The row's description, as the page shows it, or null.
   */
  public readonly description: string | null;

  /**
   * Creates a row.
   *
   * @param id The row's id, `<module id>.<name>`.
   * @param title The row's title, which is not blank.
   * @param description The row's description, if it has one.
   * @throws ArgumentException synchronously when the id is not
   * `<module id>.<name>` or the title is blank.
   * @example
   * ```ts
   * import { SettingsRow } from "@noldova/desktop.window";
   *
   * export const server: SettingsRow = new SettingsRow("notes.sync.server", "Sync server", "Where your notes sync to.");
   * ```
   */
  public constructor(id: string, title: string, description?: string | null);
}

/**
 * A note a window part supplies to one of its dynamic menu groups, beside
 * its rows or alone: a short, muted text that is no row, such as "No commands
 * yet". The keys pass over it, and it describes its menu for screen readers.
 */
export declare class MenuNoteContribution {
  /**
   * The note's text.
   */
  public readonly text: string;

  /**
   * Creates the note.
   *
   * @param text The text, not blank.
   * @throws ArgumentException synchronously when the text is blank.
   * @example
   * ```ts
   * import { type IWindowPartContext, MenuNoteContribution } from "@noldova/desktop.window";
   *
   * export function provideNoRecent(context: IWindowPartContext): () => void {
   *   return context.provideMenuGroup("notes.recent", () => [new MenuNoteContribution("No notes yet")]);
   * }
   * ```
   */
  public constructor(text: string);
}

/**
 * A row a window part supplies to one of its dynamic menu groups: a command
 * with its arguments, an optional label, an optional icon and an optional
 * count.
 */
export declare class MenuRowContribution {
  /**
   * The command the row runs, `<module id>.<name>`.
   */
  public readonly command: string;

  /**
   * The arguments, into which the menu's context object is merged, the
   * row's own fields winning.
   */
  public readonly commandArguments: JsonObject;

  /**
   * The row's label, or null to show the command's title.
   */
  public readonly label: string | null;

  /**
   * The row's icon, a Material Symbols name, or null to show the command's
   * icon. The row shows it wherever it shows its command's: in a menu, in a
   * submenu, as a button in a tab row or a toolbar, and in command search.
   */
  public readonly icon: string | null;

  /**
   * The row's count, such as "3 open", shown at the row's end in the muted
   * text in a menu or a submenu, or null for none; blank text shows none.
   */
  public readonly count: string | null;

  /**
   * Creates the row.
   *
   * @param command The command, from the module or a dependency.
   * @param commandArguments The arguments; `{}` when left out.
   * @param label The label, not blank; the command's title when left out or
   * null.
   * @param icon The icon, a Material Symbols name, not blank; the command's
   * icon when left out or null.
   * @param count The count's text, shown at the row's end; none when left
   * out, null or blank.
   * @throws ArgumentException synchronously when the command is not
   * `<module id>.<name>`, or the label or the icon is blank.
   * @example
   * ```ts
   * import { MenuRowContribution } from "@noldova/desktop.window";
   *
   * export const row: MenuRowContribution = new MenuRowContribution("notes.open", { note: "n1" }, "Groceries", "shopping_cart");
   * ```
   */
  public constructor(command: string, commandArguments?: JsonObject, label?: string | null, icon?: string | null, count?: string | null);
}

/**
 * The handle of a notification a window part posted, which dismisses it.
 */
export declare class NotificationHandle {
  /**
   * The notification's id, which no other notification has; empty for a post
   * a withdrawn context ignored.
   */
  public readonly id: string;

  /**
   * Creates the handle. The window creates it for each post; a test double
   * creates its own.
   *
   * @param id The notification's id.
   * @param remove Removes the notification.
   * @example
   * ```ts
   * import { NotificationHandle } from "@noldova/desktop.window";
   *
   * export const handle: NotificationHandle = new NotificationHandle("1", () => undefined);
   * ```
   */
  public constructor(id: string, remove: () => void);

  /**
   * Removes the notification; nothing happens once it is gone, or once a later
   * post of the same kind and key replaced it.
   *
   * @example
   * ```ts
   * import type { NotificationHandle } from "@noldova/desktop.window";
   *
   * export function finish(handle: NotificationHandle): void {
   *   handle.dismiss();
   * }
   * ```
   */
  public dismiss(): void;
}

/**
 * A registered status-bar item, which its window part updates.
 */
export declare class StatusBarItem {
  /**
   * The item's name, `<module id>.<name>`.
   */
  public readonly name: string;

  /**
   * The side it stands on.
   */
  public readonly side: StatusBarSide;

  /**
   * What it shows now.
   */
  public readonly state: Signal<StatusBarItemState>;

  /**
   * Creates the registered item. The window creates it when a part
   * registers the item; a test double creates its own.
   *
   * @param contribution The item as registered.
   * @param check Throws when a state may not be shown, such as one whose
   * command another module owns; it checks the first state and every update.
   * @throws Error synchronously when `check` throws for the first state.
   * @example
   * ```ts
   * import { StatusBarItem, StatusBarItemContribution, StatusBarItemState, StatusBarSide } from "@noldova/desktop.window";
   *
   * export const item: StatusBarItem = new StatusBarItem(new StatusBarItemContribution("clock.time", StatusBarSide.Right, new StatusBarItemState("12:00")), () => undefined);
   * ```
   */
  public constructor(contribution: StatusBarItemContribution, check: (state: StatusBarItemState) => void);

  /**
   * Changes what the item shows.
   *
   * @param state The new state.
   * @throws Error synchronously when its command belongs to neither the
   * module nor a dependency; the item keeps its state.
   * @example
   * ```ts
   * import { type StatusBarItem, StatusBarItemState } from "@noldova/desktop.window";
   *
   * export function showTime(item: StatusBarItem, time: string): void {
   *   item.update(new StatusBarItemState(time, { tooltip: `The time is ${time}` }));
   * }
   * ```
   */
  public update(state: StatusBarItemState): void;
}

/**
 * A status-bar item a window part registers: its name, side and first
 * state.
 */
export declare class StatusBarItemContribution {
  /**
   * The item's name, `<module id>.<name>`.
   */
  public readonly name: string;

  /**
   * The side it stands on.
   */
  public readonly side: StatusBarSide;

  /**
   * What it shows first.
   */
  public readonly state: StatusBarItemState;

  /**
   * Creates the item.
   *
   * @param name The item's name, which the module declares in
   * `contributes.statusBarItems`.
   * @param side The side it stands on, in module order and then declared
   * order.
   * @param state What it shows first.
   * @throws ArgumentException synchronously when the name is not
   * `<module id>.<name>`.
   * @example
   * ```ts
   * import { StatusBarItemContribution, StatusBarItemState, StatusBarSide } from "@noldova/desktop.window";
   *
   * export const time: StatusBarItemContribution = new StatusBarItemContribution("clock.time", StatusBarSide.Right, new StatusBarItemState("12:00"));
   * ```
   */
  public constructor(name: string, side: StatusBarSide, state: StatusBarItemState);
}

/**
 * What a status-bar item shows: text, an icon or both, a tooltip, and the
 * command it runs.
 */
export declare class StatusBarItemState {
  /**
   * The text, which may be empty when the item has an icon and a tooltip,
   * or while it is hidden.
   */
  public readonly text: string;

  /**
   * The glyph, or null when it has none.
   */
  public readonly icon: string | null;

  /**
   * The tooltip, or null when the text names the item.
   */
  public readonly tooltip: string | null;

  /**
   * The command the item runs, or null when it runs none and is no button.
   */
  public readonly command: string | null;

  /**
   * The arguments the command runs with; null when it has none.
   */
  public readonly commandArguments: JsonValue;

  /**
   * Whether the item is hidden, taking no space in the status bar.
   */
  public readonly isHidden: boolean;

  /**
   * The tone of its text and icon.
   */
  public readonly tone: StatusBarItemTone;

  /**
   * The item's accessible name: its tooltip, or else its text.
   */
  public get label(): string;

  /**
   * Creates the state.
   *
   * @param text The text; empty only with an icon and a tooltip, or while
   * the item is hidden.
   * @param options The icon, tooltip, command, visibility and tone; none
   * when left out.
   * @throws ArgumentException synchronously when the icon or tooltip is
   * blank, a shown item's text is blank without an icon or without a
   * tooltip, or the command is not `<module id>.<name>`.
   * @example
   * ```ts
   * import { StatusBarItemState } from "@noldova/desktop.window";
   *
   * export const alarm: StatusBarItemState = new StatusBarItemState("", { icon: "alarm", tooltip: "Alarm at 7:00", command: "clock.showAlarms" });
   * ```
   * @example
   * ```ts
   * import { StatusBarItemState, StatusBarItemTone } from "@noldova/desktop.window";
   *
   * export const synced: StatusBarItemState = new StatusBarItemState("Synced", { tone: StatusBarItemTone.Muted });
   * export const waiting: StatusBarItemState = new StatusBarItemState("", { isHidden: true });
   * ```
   * @example
   * ```ts
   * import { StatusBarItemState } from "@noldova/desktop.window";
   *
   * // @ts-expect-error
   * export const unnamed: StatusBarItemState = new StatusBarItemState({ icon: "alarm" });
   * ```
   */
  public constructor(text: string, options?: IStatusBarItemOptions);
}

/**
 * A registered top-bar action, which its window part updates.
 */
export declare class TopBarAction {
  /**
   * The action's name, `<module id>.<name>`.
   */
  public readonly name: string;

  /**
   * The side of the top row it stands on.
   */
  public readonly side: TopBarSide;

  /**
   * What it shows and runs now.
   */
  public readonly state: Signal<TopBarActionState>;

  /**
   * Creates the registered action. The window creates it when a part
   * registers the action; a test double creates its own.
   *
   * @param contribution The action as registered.
   * @param check Throws when a state may not be shown, such as one whose
   * command another module owns; it checks the first state and every update.
   * @throws Error synchronously when `check` throws for the first state.
   * @example
   * ```ts
   * import { TopBarAction, TopBarActionContribution, TopBarActionState } from "@noldova/desktop.window";
   *
   * export const action: TopBarAction = new TopBarAction(new TopBarActionContribution("notes.sync", new TopBarActionState("sync", "Sync notes", "notes.sync")), () => undefined);
   * ```
   */
  public constructor(contribution: TopBarActionContribution, check: (state: TopBarActionState) => void);

  /**
   * Changes what the action shows and runs.
   *
   * @param state The new state.
   * @throws Error synchronously when its command belongs to neither the
   * module nor a dependency; the action keeps its state.
   * @example
   * ```ts
   * import { type TopBarAction, TopBarActionState } from "@noldova/desktop.window";
   *
   * export function hideWhileSyncing(action: TopBarAction, isSyncing: boolean): void {
   *   action.update(new TopBarActionState("sync", "Sync notes", "notes.sync", { isHidden: isSyncing }));
   * }
   * ```
   */
  public update(state: TopBarActionState): void;
}

/**
 * A top-bar action a window part registers: its name, first state and side.
 */
export declare class TopBarActionContribution {
  /**
   * The action's name, `<module id>.<name>`.
   */
  public readonly name: string;

  /**
   * What it shows and runs first.
   */
  public readonly state: TopBarActionState;

  /**
   * The side of the top row it stands on.
   */
  public readonly side: TopBarSide;

  /**
   * Creates the action.
   *
   * @param name The action's name, which the module declares in
   * `contributes.topBarActions`.
   * @param state What it shows and runs first.
   * @param side The side it asks for, in module order and then declared
   * order; the end when left out.
   * @throws ArgumentException synchronously when the name is not
   * `<module id>.<name>`.
   * @example
   * ```ts
   * import { TopBarActionContribution, TopBarActionState, TopBarSide } from "@noldova/desktop.window";
   *
   * export const search: TopBarActionContribution = new TopBarActionContribution("notes.search", new TopBarActionState("search", "Search notes", "notes.search"), TopBarSide.Start);
   * ```
   */
  public constructor(name: string, state: TopBarActionState, side?: TopBarSide);
}

/**
 * What {@link IWindowPartContext.confirmAsync} asks: the dialog's title, its
 * text and what its confirming button says.
 */
export declare class Confirmation {
  /**
   * The dialog's title.
   */
  public readonly title: string;

  /**
   * What happens once the person confirms, as plain text.
   */
  public readonly text: string;

  /**
   * The confirming button's text, which says what it does.
   */
  public readonly confirmLabel: string;

  /**
   * Whether confirming destroys something, which gives the confirming button
   * the danger look.
   */
  public readonly isDestructive: boolean;

  /**
   * Creates the question.
   *
   * @param title The dialog's title, not blank.
   * @param text What happens once the person confirms, not blank.
   * @param confirmLabel The confirming button's text, not blank, such as
   * "Delete the note" rather than "OK".
   * @param isDestructive Whether confirming destroys something; false when
   * left out.
   * @throws ArgumentException synchronously when any of them is blank.
   * @example
   * ```ts
   * import { Confirmation } from "@noldova/desktop.window";
   *
   * export function deleteQuestion(title: string): Confirmation {
   *   return new Confirmation("Delete this note?", `${title} is deleted for good.`, "Delete the note", true);
   * }
   * ```
   */
  public constructor(title: string, text: string, confirmLabel: string, isDestructive?: boolean);
}

/**
 * The button beside the line Settings shows under a setting: a title and the
 * command it runs.
 */
export declare class SettingNoteAction {
  /**
   * The button's text.
   */
  public readonly title: string;

  /**
   * The command it runs, without arguments; the button is disabled while the
   * command is not registered or not enabled.
   */
  public readonly command: string;

  /**
   * Creates the action.
   *
   * @param title The button's text, not blank.
   * @param command The command, `<module id>.<name>`.
   * @throws ArgumentException synchronously when the title is blank or the
   * command is not `<module id>.<name>`.
   * @example
   * ```ts
   * import { type IWindowPartContext, SettingNoteAction } from "@noldova/desktop.window";
   *
   * export function showFailedSync(context: IWindowPartContext): void {
   *   context.setSettingNote("notes.sync", "The last sync failed.", new SettingNoteAction("Sync now", "notes.syncNow"));
   * }
   * ```
   */
  public constructor(title: string, command: string);
}

/**
 * What a top-bar action shows and runs: an icon button with a title.
 */
export declare class TopBarActionState {
  /**
   * The glyph of its button.
   */
  public readonly icon: string;

  /**
   * The title, its tooltip and accessible name; while its command can't run, it names why.
   */
  public readonly title: string;

  /**
   * The command it runs; while the command can't run, because it is not registered or not enabled, the button stays focusable, marked unavailable, and runs nothing.
   */
  public readonly command: string;

  /**
   * The arguments the command runs with; null when it has none.
   */
  public readonly commandArguments: JsonValue;

  /**
   * Whether the action is hidden.
   */
  public readonly isHidden: boolean;

  /**
   * Creates the state.
   *
   * @param icon The glyph, not blank.
   * @param title The title, not blank.
   * @param command The command, `<module id>.<name>`.
   * @param options The arguments and visibility; none when left out.
   * @throws ArgumentException synchronously when the icon or title is blank
   * or the command is not `<module id>.<name>`.
   * @example
   * ```ts
   * import { TopBarActionState } from "@noldova/desktop.window";
   *
   * export const sync: TopBarActionState = new TopBarActionState("sync", "Sync notes", "notes.sync", { commandArguments: { force: true } });
   * ```
   */
  public constructor(icon: string, title: string, command: string, options?: ITopBarActionOptions);
}

/**
 * The badge on a view's icon or after its tab's title: a count or a dot,
 * with a description for its accessible name.
 */
export declare class ViewBadge {
  /**
   * The count, or null for a dot.
   */
  public readonly count: number | null;

  /**
   * What the badge means, which the view's accessible name includes.
   */
  public readonly description: string;

  /**
   * Creates the badge.
   *
   * @param count A whole number from 1, or null for a dot.
   * @param description What the badge means, not blank.
   * @throws ArgumentException synchronously when the count is not a whole
   * number from 1 or the description is blank.
   * @example
   * ```ts
   * import { ViewBadge } from "@noldova/desktop.window";
   *
   * export const changed: ViewBadge = new ViewBadge(null, "Notes changed elsewhere");
   * ```
   */
  public constructor(count: number | null, description: string);
}

/**
 * A view a window part registers: content for a panel, in a dock or in the
 * middle, with its title and icon.
 */
export declare class ViewContribution {
  /**
   * The view's name, `<module id>.<name>`.
   */
  public readonly name: string;

  /**
   * The title of its tab.
   */
  public readonly title: string;

  /**
   * The glyph of its tab.
   */
  public readonly icon: string;

  /**
   * The dock it opens in until the person moves it.
   */
  public readonly defaultSide: DockSide;

  /**
   * Whether it shows in a new layout.
   */
  public readonly isShownByDefault: boolean;

  /**
   * Loads the component the view shows.
   */
  public readonly loadComponent: () => Promise<Type<unknown>>;

  /**
   * The padding the view declares, or null when its module decides.
   */
  public readonly padding: ContentPadding | null;

  /**
   * Whether the view opens as many tabs, one for each instance.
   */
  public readonly hasInstances: boolean;

  /**
   * The menu place shown in the tab row of a group holding its tabs, or
   * null for none.
   */
  public readonly tabRowPlace: string | null;

  /**
   * Whether a person can rename the view's instance tabs in place, as
   * {@link IViewOptions.isRenamable} describes it.
   */
  public readonly isRenamable: boolean;

  /**
   * The group it opens in on its default side in a new layout, as
   * {@link IViewOptions.defaultGroup} describes it; 0 when left out.
   */
  public readonly defaultGroup: number;

  /**
   * Its tab's place in its group's tab row in a new layout, as
   * {@link IViewOptions.defaultOrder} describes it, or null for none.
   */
  public readonly defaultOrder: number | null;

  /**
   * The width, in rem, the view would like the document area to have while
   * it is the active document, as {@link IViewOptions.preferredWidth}
   * describes it, or null.
   */
  public readonly preferredWidth: number | null;

  /**
   * Creates the view's contribution.
   *
   * @param name The view's name, `<module id>.<name>`.
   * @param title The title of its tab, not blank.
   * @param icon The glyph of its tab, not blank.
   * @param defaultSide The dock it opens in.
   * @param isShownByDefault Whether it shows in a new layout.
   * @param loadComponent Loads the component the view shows, which a part
   * loads lazily so activation stays light.
   * @param padding The padding of its page; left out, its module decides.
   * @param options Whether it has instances, the place of its tab-row
   * buttons, its group and order in a new layout and its preferred width,
   * as {@link IViewOptions} describes them; none when left out.
   * @throws ArgumentException synchronously when the name or the tab-row
   * place is not `<module id>.<name>`, the title or icon is blank, the
   * default group or order is not a whole number of 0 or more, or the
   * preferred width is not a finite number greater than 0.
   * @example
   * ```ts
   * import { Component } from "@angular/core";
   * import { ContentPadding, DockSide, ViewContribution } from "@noldova/desktop.window";
   *
   * @Component({ selector: "nol-terminal-panel", template: "<div class=\"terminal\"></div>" })
   * export class TerminalPanelComponent {
   * }
   *
   * export const terminal: ViewContribution = new ViewContribution("terminal.panel", "Terminal", "terminal", DockSide.Bottom, true,
   *   () => Promise.resolve(TerminalPanelComponent), ContentPadding.None);
   *
   * export const sessions: ViewContribution = new ViewContribution("terminal.session", "Terminal", "terminal", DockSide.Bottom, false,
   *   () => Promise.resolve(TerminalPanelComponent), ContentPadding.None, { hasInstances: true, tabRowPlace: "terminal.tabRow" });
   *
   * export const changes: ViewContribution = new ViewContribution("terminal.history", "History", "history", DockSide.Right, true,
   *   () => Promise.resolve(TerminalPanelComponent), undefined, { defaultGroup: 1, defaultOrder: 20 });
   * ```
   */
  public constructor(name: string, title: string, icon: string, defaultSide: DockSide, isShownByDefault: boolean, loadComponent: () => Promise<Type<unknown>>,
    padding?: ContentPadding, options?: IViewOptions);
}

/**
 * The injection tokens of the window-part contract.
 */
export declare class WindowPartTokens {
  /**
   * The {@link IWindowPartContext} of the window part whose views and
   * documents the component belongs to.
   */
  public static readonly context: InjectionToken<IWindowPartContext>;

  /**
   * The {@link ContentPaddingRef} of the page the component is shown on.
   */
  public static readonly contentPadding: InjectionToken<ContentPaddingRef>;

  /**
   * Whether the page the component is shown on is in view.
   * @remarks The window keeps a tab's page while the tab is open. A hidden
   * page is taken out of the document and gets no change detection until it
   * shows again, so a component reads this signal to pause work of its own,
   * such as timers, while it is hidden.
   */
  public static readonly shown: InjectionToken<Signal<boolean>>;

  /**
   * Whether the page the component is shown on is the window's active
   * document: the active tab of the document group the person last worked in.
   * @remarks With documents side by side in several groups, each is shown,
   * and only the active group's active tab is the active document. The signal
   * changes as the active document moves between groups, by pointer, by
   * keyboard or as a saved layout restores, so a module that keeps one current
   * item for the window, such as a record another view highlights, follows it.
   * A view's page is the active document only while its tab is the active tab
   * of that group; a settings page, a placeholder and a palette never are, and
   * a web view's layer is while the tab its view is in is the active document.
   */
  public static readonly activeDocument: InjectionToken<Signal<boolean>>;

  /**
   * Whether the app's window the component is in is in front: the one the
   * system gives the person's keys to.
   * @remarks It is false while another window or another app is in front, and
   * while the window is minimized or hidden. On macOS a sheet or a panel of the
   * app over the window, such as its file dialog, leaves it true. It stays true
   * as the focus moves between the window and a web view in it, which the
   * page's own `focus` and `blur` events don't tell apart from another window
   * coming to the front.
   * A window part injects it anywhere, and its tests provide a signal of
   * their own.
   */
  public static readonly windowInFront: InjectionToken<Signal<boolean>>;
}

/**
 * Writes dates and times in the person's formats, `desktop.timeFormat` and
 * `desktop.dateTimeFormat` from Settings → General, with the 12-hour
 * defaults, `h:mm a` and `MMM d, yyyy, h:mm a`, until the settings load.
 * Show dates and times through this service, so they follow the window's
 * settings.
 *
 * It is a service of the window's root injector, which a window part's
 * components inject. Each method reads the formats as signals, so a template
 * or a `computed` that calls it redraws when a format changes. The shorter
 * forms keep the date-and-time format's order and separators, without the
 * tokens they drop.
 *
 * @example
 * ```ts
 * import { Component, inject } from "@angular/core";
 * import { TimeFormatService } from "@noldova/desktop.window";
 *
 * @Component({
 *   selector: "nol-notes-saved",
 *   template: "<span>Saved {{ times.time(savedAt) }}</span>"
 * })
 * export class NotesSavedComponent {
 *   protected readonly times: TimeFormatService = inject(TimeFormatService);
 *   protected readonly savedAt: number = Date.now();
 * }
 * ```
 */
export declare class TimeFormatService {
  /**
   * Writes the time of a moment in `desktop.timeFormat`, such as `1:05 PM`, or
   * `13:05` for `HH:mm`.
   *
   * @param at The moment, as milliseconds since the epoch or an ISO 8601 text.
   * @returns The time.
   * @example
   * ```ts
   * import type { TimeFormatService } from "@noldova/desktop.window";
   *
   * export function lastRun(times: TimeFormatService, at: number): string {
   *   return `Last run at ${times.time(at)}`;
   * }
   * ```
   */
  public time(at: string | number): string;

  /**
   * Writes a moment's date and time in `desktop.dateTimeFormat`, such as
   * `Oct 22, 2026, 1:05 PM`, or `22 Oct 2026, 13:05` for `d MMM yyyy, HH:mm`.
   *
   * @param at The moment, as milliseconds since the epoch or an ISO 8601 text.
   * @returns The date and time.
   * @example
   * ```ts
   * import type { TimeFormatService } from "@noldova/desktop.window";
   *
   * export function commitTooltip(times: TimeFormatService, committedAt: string): string {
   *   return `Committed ${times.dateTime(committedAt)}`;
   * }
   * ```
   */
  public dateTime(at: string | number): string;

  /**
   * Writes the time of a moment in `desktop.timeFormat` with its seconds after
   * the minutes, with the format's own separator and clock, such as
   * `2:04:07 PM`, or `14:04:07` for `HH:mm` and `14.04.07` for `H.mm`, so
   * moments within the same minute differ. A separator of letters or quoted
   * text, as in `H'h'mm`, gives way to a colon between minutes and seconds,
   * such as `14h04:07`. A format that already shows seconds or shows
   * no minutes is written as it is.
   *
   * @param at The moment, as milliseconds since the epoch or an ISO 8601 text.
   * @returns The time with its seconds.
   * @example
   * ```ts
   * import type { TimeFormatService } from "@noldova/desktop.window";
   *
   * export function savedAt(times: TimeFormatService, at: number): string {
   *   return `Saved at ${times.timeWithSeconds(at)}`;
   * }
   * ```
   */
  public timeWithSeconds(at: string | number): string;

  /**
   * Writes a moment's date and time in `desktop.dateTimeFormat` with its
   * seconds after the minutes, with the format's own separator and clock,
   * such as `Nov 30, 2026, 2:04:07 PM`, or `30 Nov 2026, 14:04:07` for
   * `d MMM yyyy, HH:mm`, so things made within the same minute, such as saved
   * copies of a folder, can be told apart. A separator of letters or quoted
   * text gives way to a colon between minutes and seconds. A format
   * that already shows seconds or shows no minutes is written as it is.
   *
   * @param at The moment, as milliseconds since the epoch or an ISO 8601 text.
   * @returns The date and time with its seconds.
   * @example
   * ```ts
   * import type { TimeFormatService } from "@noldova/desktop.window";
   *
   * export function copyLabel(times: TimeFormatService, copiedAt: string): string {
   *   return `Copy of ${times.dateTimeWithSeconds(copiedAt)}`;
   * }
   * ```
   */
  public dateTimeWithSeconds(at: string | number): string;

  /**
   * Writes a moment's date and time in `desktop.dateTimeFormat` without its
   * year or weekday, such as `Oct 22, 1:05 PM`, for a moment of this year.
   *
   * @param at The moment, as milliseconds since the epoch or an ISO 8601 text.
   * @returns The date and time, without the year or weekday.
   * @example
   * ```ts
   * import type { TimeFormatService } from "@noldova/desktop.window";
   *
   * export function recentLabel(times: TimeFormatService, at: number): string {
   *   return times.shortDateTime(at);
   * }
   * ```
   */
  public shortDateTime(at: string | number): string;

  /**
   * Writes a moment's date in `desktop.dateTimeFormat` without its time, such
   * as `Oct 22, 2026`. A format with no date token writes `d MMM yyyy`.
   *
   * @param at The moment, as milliseconds since the epoch or an ISO 8601 text.
   * @returns The date, with its year and without the time.
   * @example
   * ```ts
   * import type { TimeFormatService } from "@noldova/desktop.window";
   *
   * export function releaseDate(times: TimeFormatService, publishedAt: string): string {
   *   return times.date(publishedAt);
   * }
   * ```
   */
  public date(at: string | number): string;

  /**
   * Writes a moment's date in `desktop.dateTimeFormat` without its year,
   * weekday or time, such as `Oct 22`. A format with no date token writes
   * `d MMM`.
   *
   * @param at The moment, as milliseconds since the epoch or an ISO 8601 text.
   * @returns The day and month.
   * @example
   * ```ts
   * import type { TimeFormatService } from "@noldova/desktop.window";
   *
   * export function dayLabel(times: TimeFormatService, at: number): string {
   *   return times.shortDate(at);
   * }
   * ```
   */
  public shortDate(at: string | number): string;

  /**
   * Writes a moment's short weekday and its time in `desktop.timeFormat`,
   * such as `Thu 1:05 PM`, for a moment of this week.
   *
   * @param at The moment, as milliseconds since the epoch or an ISO 8601 text.
   * @returns The weekday and time.
   * @example
   * ```ts
   * import type { TimeFormatService } from "@noldova/desktop.window";
   *
   * export function thisWeekLabel(times: TimeFormatService, at: number): string {
   *   return times.weekdayTime(at);
   * }
   * ```
   */
  public weekdayTime(at: string | number): string;
}

/**
 * The toolbar band of the view or document a tab shows, with
 * `<nol-view-toolbar-band />` where the page wants it. It shows the
 * module's toolbars whose place in `menus.json` names the page's view or
 * document as its `band`, with the window's band's look, dragging, drop
 * line, new rows and Toolbars context menu; a toolbar never leaves its
 * band, and the band shows nothing on a page that isn't a tab's, or while
 * none of its toolbars has rows. Each row's command gets `view` or
 * `document`, the page's name, and `instance`, the tab's instance when it
 * has one, as arguments. Every tab of the view or document shares one
 * arrangement, which the layout keeps and Reset the layout clears.
 *
 * @example
 * ```ts
 * import { Component } from "@angular/core";
 * import { ViewToolbarBandComponent } from "@noldova/desktop.window";
 *
 * @Component({
 *   selector: "nol-notes-page",
 *   imports: [ViewToolbarBandComponent],
 *   template: "<nol-view-toolbar-band /><div class=\"notes\"></div>"
 * })
 * export class NotesPageComponent {
 * }
 * ```
 */
export declare class ViewToolbarBandComponent {
}

/**
 * Marks its host element as keeping Ctrl keys, such as a terminal that gives
 * Ctrl+key to its shell, with `nolKeepsCtrlKeys`. On Windows and Linux, a
 * key pressed inside the element runs the window command bound to it, as
 * elsewhere, unless the element prevented its default; a Ctrl+Shift+key with
 * no binding of its own runs the command bound to the same key with Ctrl
 * alone, while one bound to a disabled command, or to one a dialog holds,
 * runs nothing. The editing commands, Undo, Redo, Cut, Copy, Paste and Select all,
 * never run from a key there, and the window leaves those keys' defaults to
 * the element. On macOS, where the window's keys use Cmd, nothing changes.
 * {@link IWindowPartContext.findWindowCommand} reads keys by the same rule.
 *
 * @example
 * ```ts
 * import { Component } from "@angular/core";
 * import { KeepsCtrlKeysDirective } from "@noldova/desktop.window";
 *
 * @Component({
 *   selector: "nol-terminal-pane",
 *   imports: [KeepsCtrlKeysDirective],
 *   template: "<div class=\"terminal\" nolKeepsCtrlKeys></div>"
 * })
 * export class TerminalPaneComponent {
 * }
 * ```
 */
export declare class KeepsCtrlKeysDirective {
}
