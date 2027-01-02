/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class NotesSections {
  private static readonly lists: Map<string, HTMLElement> = new Map();
  private static readonly waiting: Map<string, (list: HTMLElement) => void> = new Map();

  public static attach(instance: string, list: HTMLElement): () => void {
    NotesSections.lists.set(instance, list);
    NotesSections.waiting.get(instance)?.(list);
    NotesSections.waiting.delete(instance);
    return () => {
      if (NotesSections.lists.get(instance) === list)
        NotesSections.lists.delete(instance);
    };
  }

  public static read(instance: string): string | undefined {
    const list = NotesSections.lists.get(instance);
    return Object.isUndefined(list) ? undefined : String(Math.round(list.scrollTop / NotesSections.heightOf(list)));
  }

  public static async showAsync(instance: string, section: number): Promise<boolean> {
    const list = NotesSections.lists.get(instance) ?? await new Promise<HTMLElement>(resolve => NotesSections.waiting.set(instance, resolve));
    if (section >= list.children.length)
      return false;
    list.scrollTop = section * NotesSections.heightOf(list);
    return true;
  }

  private static heightOf(list: HTMLElement): number {
    return list.firstElementChild?.getBoundingClientRect().height ?? 1;
  }
}
