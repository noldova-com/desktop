/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { IKeyStroke, KeyChord } from "@noldova/desktop.protocol";

import type { CommandContribution } from "./command-contribution.js";
import { ShortcutCollision } from "./shortcut-collision.js";
import { ShortcutEntry } from "./shortcut-entry.js";
import type { ShortcutBinding } from "./shortcut-binding.js";
import { Resources } from "../../resources.js";

export class ShortcutMap {
  private readonly platform: string;
  private readonly entries: ShortcutEntry[] = [];
  private readonly partEntries: ShortcutEntry[] = [];
  private readonly collisionList: ShortcutCollision[] = [];
  private readonly pageKeys: Set<KeyChord> = new Set();
  private readonly partFirstKeys: Set<KeyChord> = new Set();

  public constructor(shellKeys: readonly (readonly [KeyChord, string])[], commands: readonly CommandContribution[], bindings: readonly ShortcutBinding[], platform: string,
    pageFirst: readonly KeyChord[] = [], partFirst: readonly KeyChord[] = [], unkeyed: ReadonlySet<string> = new Set()) {
    this.platform = platform;
    const names = new Set(commands.map(t => t.name));
    const bound = new Set(bindings.map(t => t.command));
    for (const binding of bindings) {
      if (!Object.isNull(binding.key) && names.has(binding.command))
        this.assign(binding.key, binding.command);
    }
    for (const [key, command] of shellKeys) {
      if (!names.has(command) || bound.has(command) || unkeyed.has(command))
        continue;
      const isAssigned = this.assign(key, command, pageFirst.some(t => t.isSameOn(key, platform)));
      if (isAssigned && partFirst.some(t => t.isSameOn(key, platform)))
        this.partFirstKeys.add(key);
    }
    for (const command of commands) {
      if (!Object.isNull(command.defaultKey) && !bound.has(command.name) && !unkeyed.has(command.name))
        this.assignDefault(command.defaultKey, command.name);
    }
  }

  public get keys(): readonly KeyChord[] {
    return this.entries.map(t => t.key);
  }

  public get pairs(): readonly (readonly [KeyChord, string])[] {
    return this.entries.map(t => [t.key, t.command] as const);
  }

  public get viewKeys(): readonly KeyChord[] {
    return this.keys.filter(t => !this.pageKeys.has(t));
  }

  public get collisions(): readonly ShortcutCollision[] {
    return this.collisionList;
  }

  public find(stroke: IKeyStroke): string | undefined {
    return this.entries.find(t => t.key.matches(stroke, this.platform))?.command;
  }

  public findInPart(stroke: IKeyStroke, owner: string): string | undefined {
    return this.partEntries.find(t => t.key.matches(stroke, this.platform) && ShortcutMap.ownerOf(t.command) === owner)?.command;
  }

  public keyOf(command: string): KeyChord | null {
    return [...this.entries, ...this.partEntries].find(t => t.command === command)?.key ?? null;
  }

  public keysOf(command: string): readonly KeyChord[] {
    return [...this.entries, ...this.partEntries].filter(t => t.command === command).map(t => t.key);
  }

  public isPartFirst(key: KeyChord): boolean {
    return [...this.partFirstKeys].some(t => t.isSameOn(key, this.platform));
  }

  public holderOf(key: KeyChord): string | undefined {
    return this.entries.find(t => this.conflicts(t.key, key))?.command;
  }

  private conflicts(left: KeyChord, right: KeyChord): boolean {
    return Object.isNull(left.second) || Object.isNull(right.second)
      ? left.first.isSameOn(right.first, this.platform)
      : left.isSameOn(right, this.platform);
  }

  private assign(key: KeyChord, command: string, isPageFirst: boolean = false): boolean {
    const holder = this.holderOf(key);
    if (!Object.isUndefined(holder)) {
      this.collisionList.push(new ShortcutCollision(key, holder, command));
      return false;
    }
    this.entries.push(new ShortcutEntry(key, command));
    if (isPageFirst)
      this.pageKeys.add(key);
    return true;
  }

  private static ownerOf(name: string): string {
    return name.slice(0, name.indexOf(Resources.contributionSeparator));
  }

  private assignDefault(key: KeyChord, command: string): void {
    if (!this.isPartFirst(key)) {
      this.assign(key, command);
      return;
    }
    const owner = ShortcutMap.ownerOf(command);
    const holder = this.partEntries.find(t => this.conflicts(t.key, key) && ShortcutMap.ownerOf(t.command) === owner);
    if (Object.isUndefined(holder))
      this.partEntries.push(new ShortcutEntry(key, command));
    else
      this.collisionList.push(new ShortcutCollision(key, holder.command, command));
  }
}
