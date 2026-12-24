/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FullScreenCommand {
  public static readonly primary: "control" | "meta" = process.platform === "darwin" ? "meta" : "control";

  public static readonly regions: FullScreenCommand = new FullScreenCommand("F6", "F6", [], ".nol-status-bar-item");
  public static readonly nextTab: FullScreenCommand = new FullScreenCommand("Ctrl+Tab", "Tab", ["control"], "nol-tab.nol-tab-selected");
  public static readonly closeTab: FullScreenCommand =
    new FullScreenCommand("the shortcut that closes a tab", "W", [FullScreenCommand.primary], ".nol-notes-note-tag");
  public static readonly menu: FullScreenCommand = new FullScreenCommand("Alt with a menu's letter", "F", ["alt"], "[role=menuitem]");
  public static readonly search: FullScreenCommand = new FullScreenCommand("Search", "K", [FullScreenCommand.primary], ".nol-search-pane [role=combobox]");
  public static readonly all: readonly FullScreenCommand[] = [
    FullScreenCommand.regions, FullScreenCommand.nextTab, FullScreenCommand.closeTab, FullScreenCommand.menu, FullScreenCommand.search
  ];

  public readonly name: string;
  public readonly key: string;
  public readonly modifiers: readonly ("control" | "meta" | "alt")[];
  public readonly target: string;

  private constructor(name: string, key: string, modifiers: readonly ("control" | "meta" | "alt")[], target: string) {
    this.name = name;
    this.key = key;
    this.modifiers = modifiers;
    this.target = target;
  }
}
