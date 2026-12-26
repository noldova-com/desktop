/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ApplicationRef, EnvironmentProviders, Type } from "@angular/core";
import type { JsonValue } from "@noldova/context.json";
import type { IWindowPart } from "@noldova/desktop.window";

/**
 * What an app tells about itself in About, each value null when the app
 * gives none.
 */
export interface IProductAbout {
  /**
   * One line that says what the app is, shown under its name, or null.
   */
  readonly description: string | null;

  /**
   * The app's website, an https address that About links to by its host, or
   * null.
   */
  readonly website: string | null;

  /**
   * Where the app's releases are, an https address that About links to as
   * Releases, or null.
   */
  readonly releases: string | null;

  /**
   * What About says under Licenses, with its line breaks kept, or null.
   */
  readonly licenses: string | null;

  /**
   * The app's icons that About shows left of its name, which the build puts
   * beside the window's files, or null for an app without its
   * `icon-dark-512.png`.
   */
  readonly logo: IProductLogo | null;
}

/**
 * Where About finds the app's icon for each mode, relative to the window's
 * page.
 */
export interface IProductLogo {
  /**
   * The icon drawn dark, shown in light mode: the icons folder's
   * `icon-light-512.png`, or its `icon-dark-512.png` without it.
   */
  readonly light: string;

  /**
   * The icon drawn light, shown in dark mode: the icons folder's
   * `icon-dark-512.png`.
   */
  readonly dark: string;
}

/**
 * What an app shows in the title bar, from its `desktop.product.titleBarName`,
 * `titleBarIcon`, `titleBarDocumentTabs`, `titleBarTabStyle` and
 * `titleBarPanelActions`: the name and icon at its start, each null when the
 * app gives none, whether the document tabs stand in it, how they are drawn
 * and whether the Panel actions stand beside them.
 */
export interface IProductTitleBar {
  /**
   * The app's name, shown after the icon in the title bar's text and cut
   * short with an ellipsis before it would push the menu, or null.
   */
  readonly name: string | null;

  /**
   * The icon's address: a file's, relative to the window's page, which the
   * build copies beside the window's files under `title-bar/`, or the app's
   * data: URL as it is; null for none.
   */
  readonly icon: string | null;

  /**
   * Whether the tab row of the first document group in reading order, the
   * top-start one, stands in the title bar after the shell's buttons, with the
   * search field after it; false, the default, keeps that row in its group and
   * the search field in the title bar's centre.
   */
  readonly documentTabs: boolean;

  /**
   * How the document tabs in the title bar are drawn. `"panel"`, the default,
   * keeps each tab its own width, folds the tabs that do not fit into the
   * overflow menu and keeps the search field after the tab row. `"browser"`,
   * only with `documentTabs`, shrinks every tab equally down to a minimum
   * width before any folds, shows each tab's close button at rest too, except
   * where a marker, such as unsaved, waiting for an answer or a view at work,
   * takes its place until the tab is hovered or focused, keeps the new-tab
   * button after the last tab, keeps an empty drag area after the row's actions
   * and leaves the search field out of the title bar. In a split window it also
   * puts the tab row of every document group that touches the title bar there,
   * above its own page, draws the other document groups' rows the same way, and
   * takes the pages to the window's left, right and bottom edges, with no margin
   * and no border there.
   */
  readonly tabStyle?: "panel" | "browser";

  /**
   * Whether the Panel actions, the group's menu and its views' own actions,
   * stand after the document tabs in the title bar; true, the default. False
   * leaves them out of the title bar's tab row, while the new-tab button stays.
   */
  readonly panelActions?: boolean;

  /**
   * Whether the title bar shows the left dock's button; true, the default.
   * The dock, its command and its key stay either way.
   */
  readonly leftDock?: boolean;

  /**
   * Whether the title bar shows Back, Forward and Settings; true, the
   * default. Their commands, keys and menu rows stay either way.
   */
  readonly navigation?: boolean;
}

/**
 * Where the default layout opens one of the modules' views, from the app's
 * `desktop.product.layout.views`: each field takes the place of what the
 * view's module asks for, and one left out, null, keeps the module's.
 */
export interface IProductViewPlace {
  /**
   * The dock the view opens in, `Left`, `Right` or `Bottom`, or null.
   */
  readonly side: string | null;

  /**
   * The group the view opens in on that side, a whole number from 0, as the
   * view's own `defaultGroup` numbers it, or null.
   */
  readonly group: number | null;

  /**
   * The tab's place in its group's tab row, a whole number from 0, lowest
   * first, compared with the other views' orders, or null.
   */
  readonly order: number | null;
}

/**
 * The app's default layout, from its `desktop.product.layout`, which a fresh
 * window and Reset the layout open; a layout the person has keeps what they
 * saved.
 */
export interface IProductLayout {
  /**
   * The places of the modules' views, by view name, over the places their
   * modules ask for; a name no module registers changes nothing.
   */
  readonly views: Readonly<Record<string, IProductViewPlace>>;

  /**
   * The docks, `Left`, `Right` or `Bottom`, that start collapsed to their
   * strips of tab icons; a dock with no view starts collapsed either way.
   */
  readonly collapsedDocks: readonly string[];
}

/**
 * What an app's build gives the window when it starts it: what the build
 * generates from the app and its modules, which the window package itself
 * doesn't hold.
 */
export interface IWindowInputs {
  /**
   * The product's name, which the page's title, the app menu and the
   * window's messages show.
   */
  readonly productName: string;

  /**
   * What About shows of the app beside its name, from the app's
   * `desktop.product.about`, which the build writes as `productAbout`; About
   * shows none of it when it is left out.
   */
  readonly about?: IProductAbout;

  /**
   * The name and icon the title bar shows at its start, which the build
   * writes as `productTitleBar`; the title bar shows neither when it is left
   * out.
   */
  readonly titleBar?: IProductTitleBar;

  /**
   * The app's places for its modules' views and the docks it starts
   * collapsed, which the build writes as `productLayout`; the default layout
   * is the modules' own when it is left out.
   */
  readonly layout?: IProductLayout;

  /**
   * The names of Noldova Desktop's own menu groups the app leaves out of the
   * menus, with their commands' default keys and their rows in the command
   * list, unless a group it shows runs the same command. The build writes
   * them as `productHiddenMenuGroups`, from the app's
   * `desktop.product.hiddenMenuGroups`; every group shows when it is left out.
   */
  readonly hiddenMenuGroups?: readonly string[];

  /**
   * Whether the window row leaves out the layout button on macOS, where the
   * View menu, always in the menu bar, lists the docks, the panels and Reset
   * the layout. The build writes it as `productHideMacLayoutButton`, from the
   * app's `desktop.product.hideMacLayoutButton`; the button shows when it is
   * left out, and on Windows and Linux always.
   */
  readonly hideMacLayoutButton?: boolean;

  /**
   * Whether the window shows the status bar. The build writes it as
   * `productStatusBar`, from the app's `desktop.product.statusBar`; the bar
   * shows when it is left out. Without it, the title bar's end shows the bell
   * while something is unread, a waiting update and a module that did not
   * start, and the modules' status bar items show nowhere.
   */
  readonly statusBar?: boolean;

  /**
   * Whether the app is a web browser itself. The build writes it as
   * `productIsBrowserApp`, true when the app names a module in
   * `desktop.product.browserModule`; false when it is left out. A link's menu
   * then offers "Open in your default browser", and the window parts read it
   * as their context's `isBrowserApp`.
   */
  readonly isBrowserApp?: boolean;

  /**
   * Where each module with a window part loads it from, in the order the
   * build lists the modules.
   */
  readonly windowParts: readonly WindowPartSource[];

  /**
   * Each module's `menus.json`, by module id, for the modules that declare
   * menus.
   */
  readonly menus: Readonly<Record<string, JsonValue>>;

  /**
   * The component the Settings document shows as the kit's gallery, or null
   * in a build that leaves it out.
   */
  readonly gallery: Type<unknown> | null;

  /**
   * Providers the app's entry adds to the window's root injector, after the
   * window's own, so one of them replaces a window provider of the same
   * token; the window starts with only its own when it is left out. The
   * window gives the kit's `provideTimeFormats` the person's time and date
   * and time formats, so an entry's own replaces them.
   *
   * It is for what only the app's own compiled code can make, such as a web
   * worker, which the application build bundles only from the app's code,
   * never from a package in `node_modules`, and for what a service provided
   * in the root injector reads from it. In the example, the app's
   * `src/code-highlighting.worker.ts`, beside its entry, is the worker.
   *
   * @example
   * ```ts
   * import { WindowApplication } from "@noldova/desktop.window/build";
   * import { provideCodeHighlightingWorker } from "@noldova/ui.components.angular/code-highlighting";
   *
   * await WindowApplication.startAsync({
   *   productName,
   *   windowParts: windowPartSources,
   *   menus: moduleMenus,
   *   gallery,
   *   providers: [provideCodeHighlightingWorker(() => new Worker(new URL("./code-highlighting.worker", import.meta.url), { type: "module" }))]
   * });
   * ```
   */
  readonly providers?: readonly EnvironmentProviders[];
}

/**
 * Starts the window, which an app's entry calls once with its build's inputs.
 */
export declare class WindowApplication {
  /**
   * Names the page after the product and starts the window in the page's
   * `nol-window` element.
   *
   * @param inputs What the app's build generates for the window.
   * @returns The started application; it rejects, before it names the page,
   * when `inputs.productName` is empty or blank.
   * @example
   * ```ts
   * import { type IWindowInputs, WindowApplication } from "@noldova/desktop.window/build";
   *
   * export function startAsync(inputs: IWindowInputs): Promise<unknown> {
   *   return WindowApplication.startAsync(inputs);
   * }
   * ```
   */
  public static startAsync(inputs: IWindowInputs): Promise<ApplicationRef>;
}

/**
 * A Settings page a module declares in its `settings.json`, whose
 * component its window part registers.
 */
export interface ISettingsPageDeclaration {
  /**
   * The page's name, `<id>.<name>`, which `contributes.settingsPages` lists.
   */
  readonly name: string;

  /**
   * The page's title, which the page list, the page select and the page's
   * heading show and searching settings matches.
   */
  readonly title: string;
}

/**
 * Where a module's window part loads from, with the names the module
 * declares for it, which the build generates from the module's
 * `module.json`.
 */
export declare class WindowPartSource {
  /**
   * The module's id.
   */
  public readonly moduleId: string;

  /**
   * The ids of the modules it depends on.
   */
  public readonly dependencies: readonly string[];

  /**
   * The views it declares.
   */
  public readonly viewNames: readonly string[];

  /**
   * The documents it declares.
   */
  public readonly documentNames: readonly string[];

  /**
   * The commands it declares.
   */
  public readonly commandNames: readonly string[];

  /**
   * The status bar items it declares.
   */
  public readonly statusBarItemNames: readonly string[];

  /**
   * The top bar actions it declares.
   */
  public readonly topBarActionNames: readonly string[];

  /**
   * The notification kinds it declares.
   */
  public readonly notificationKinds: readonly string[];

  /**
   * Loads the module's window part.
   */
  public readonly load: () => Promise<IWindowPart>;

  /**
   * The placeholders it declares, at most one.
   */
  public readonly placeholderNames: readonly string[];

  /**
   * The ids of the modules it optionally depends on, which it runs without.
   */
  public readonly optionalDependencies: readonly string[];

  /**
   * The Settings pages it declares, in its `settings.json`'s order.
   */
  public readonly settingsPages: readonly ISettingsPageDeclaration[];

  /**
   * The names its documents had before, each with the document's name now,
   * from its declaration's `formerNames`.
   */
  public readonly formerDocumentNames: readonly (readonly [string, string])[];

  /**
   * Creates the source of a module's window part.
   *
   * @param moduleId The module's id, lowercase kebab-case.
   * @param dependencies The ids of the modules it depends on.
   * @param viewNames The views it declares.
   * @param documentNames The documents it declares.
   * @param commandNames The commands it declares.
   * @param statusBarItemNames The status bar items it declares.
   * @param topBarActionNames The top bar actions it declares.
   * @param notificationKinds The notification kinds it declares.
   * @param load Loads the module's window part, which the window calls when
   * the module is active.
   * @param placeholderNames The placeholders it declares, at most one; left
   * out, none.
   * @param optionalDependencies The ids of the modules it optionally depends
   * on; left out, none.
   * @param settingsPages The Settings pages it declares; left out, none.
   * @param formerDocumentNames Each name a document of it had before, with the
   * document's name now, so a tab saved under the former name reopens as the
   * document; left out, none.
   * @throws ArgumentException synchronously when the id is not lowercase
   * kebab-case.
   * @example
   * ```ts
   * import type { IWindowPart } from "@noldova/desktop.window";
   * import { WindowPartSource } from "@noldova/desktop.window/build";
   *
   * declare const part: IWindowPart;
   *
   * export const clock: WindowPartSource = new WindowPartSource("clock", [], ["clock.face"], [], [], [], [], [], () => Promise.resolve(part));
   * ```
   */
  public constructor(
    moduleId: string,
    dependencies: readonly string[],
    viewNames: readonly string[],
    documentNames: readonly string[],
    commandNames: readonly string[],
    statusBarItemNames: readonly string[],
    topBarActionNames: readonly string[],
    notificationKinds: readonly string[],
    load: () => Promise<IWindowPart>,
    placeholderNames?: readonly string[],
    optionalDependencies?: readonly string[],
    settingsPages?: readonly ISettingsPageDeclaration[],
    formerDocumentNames?: readonly (readonly [string, string])[]);
}
