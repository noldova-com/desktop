/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { CommandRun, LauncherEntry, QualifiedName } from "@noldova/desktop.protocol";
import { LauncherEntries } from "@noldova/desktop.runtime";

@TestClass
export class LauncherEntriesTests {
  @TestMethod
  public listsTheEntriesInTheModulesOrderAndThenInEachModulesOwn(): void {
    const entries = new LauncherEntries(["terminal", "notes"], () => undefined);

    entries.set("notes", [LauncherEntriesTests.entry("notes.new")]);
    entries.set("terminal", [LauncherEntriesTests.entry("terminal.zsh"), LauncherEntriesTests.entry("terminal.bash")]);

    Assert.areEqual("terminal.zsh,terminal.bash,notes.new", LauncherEntriesTests.names(entries));
    Assert.areEqual(2, entries.report.sequence);
  }

  @TestMethod
  public replacesAModulesListAndTakesItAwayWithAnEmptyOne(): void {
    let changes = 0;
    const entries = new LauncherEntries(["notes"], () => changes++);
    const given = [LauncherEntriesTests.entry("notes.new")];

    entries.set("notes", given);
    given.push(LauncherEntriesTests.entry("notes.late"));
    const first = LauncherEntriesTests.names(entries);
    entries.set("notes", [LauncherEntriesTests.entry("notes.find")]);
    const second = LauncherEntriesTests.names(entries);
    entries.set("notes", []);
    entries.set("notes", []);
    entries.clear("notes");

    Assert.areEqual("notes.new|notes.find", `${first}|${second}`);
    Assert.areEqual(0, entries.report.entries.length);
    Assert.areEqual(3, changes);
    Assert.areEqual(3, entries.report.sequence);
  }

  @TestMethod
  public takesAwayOnlyTheEntriesOfTheModuleThatGoes(): void {
    const entries = new LauncherEntries(["terminal", "notes"], () => undefined);
    entries.set("terminal", [LauncherEntriesTests.entry("terminal.zsh")]);
    entries.set("notes", [LauncherEntriesTests.entry("notes.new")]);

    entries.clear("terminal");

    Assert.areEqual("notes.new", LauncherEntriesTests.names(entries));
  }

  @TestMethod
  public reportsTheFirstTenAndTheRestOnceThereIsRoom(): void {
    const entries = new LauncherEntries(["terminal", "notes"], () => undefined);
    entries.set("terminal", Array.from({ length: 9 }, (_, t) => LauncherEntriesTests.entry(`terminal.shell${t}`)));
    entries.set("notes", [LauncherEntriesTests.entry("notes.new"), LauncherEntriesTests.entry("notes.find")]);
    const full = entries.report.entries;

    entries.clear("terminal");

    Assert.areEqual(10, full.length);
    Assert.areEqual("notes.new", full[9]?.name.text);
    Assert.areEqual("notes.new,notes.find", LauncherEntriesTests.names(entries));
  }

  private static entry(name: string): LauncherEntry {
    return new LauncherEntry(QualifiedName.parse(name), "New", new CommandRun(QualifiedName.parse(name), null));
  }

  private static names(entries: LauncherEntries): string {
    return entries.report.entries.map(t => t.name.text).join(",");
  }
}
