/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class Resources {
  public static readonly timeMethod: string = "clock.time";
  public static readonly recordMethod: string = "clock.record";
  public static readonly freezeMethod: string = "clock.freeze";
  public static readonly hearMethod: string = "clock.hear";
  public static readonly stopHearingMethod: string = "clock.stopHearing";
  public static readonly thawInterval: number = 50;
  public static readonly readingsMigration: string = "create-readings";
  public static readonly createReadingsStatement: string = "CREATE TABLE readings (time TEXT NOT NULL) STRICT";
  public static readonly insertReadingStatement: string = "INSERT INTO readings (time) VALUES (?)";
  public static readonly countReadingsStatement: string = "SELECT count(*) AS count FROM readings";
  public static readonly countColumn: string = "count";
  public static readonly tickedEvent: string = "clock.ticked";
  public static readonly alarmKind: string = "clock.alarm";
  public static readonly alarmTitle: string = "The clock started";
  public static readonly alarmText: string = "Its runtime part is running.";
  public static readonly syncKind: string = "clock.sync";
  public static readonly syncTitle: string = "Syncing the clock";
  public static readonly tickedKey: string = "ticked";
  public static readonly tickedTitle: string = "The clock ticked";
  public static readonly tickCommand: string = "clock.tick";
  public static readonly tickTitle: string = "Tick";
  public static readonly tickIcon: string = "timer";
  public static readonly tickKey: string = "Mod+Alt+T";
  public static readonly pauseCommand: string = "clock.pause";
  public static readonly pauseTitle: string = "Pause ticking";
  public static readonly tickStepSetting: string = "clock.tickStep";
  public static readonly beginWorkCommand: string = "clock.beginWork";
  public static readonly beginWorkTitle: string = "Begin work";
  public static readonly finishWorkCommand: string = "clock.finishWork";
  public static readonly finishWorkTitle: string = "Finish the work";
  public static readonly workDescription: string = "Counting the ticks";
  public static readonly keepAwakeCommand: string = "clock.keepAwake";
  public static readonly keepAwakeTitle: string = "Keep the computer awake";
  public static readonly letSleepCommand: string = "clock.letSleep";
  public static readonly letSleepTitle: string = "Let the computer sleep";
  public static readonly offerEntriesCommand: string = "clock.offerEntries";
  public static readonly offerEntriesTitle: string = "Offer launcher entries";
  public static readonly tickEntry: string = "clock.tickOnce";
  public static readonly tickEntryTitle: string = "Tick once";
  public static readonly awakeReason: string = "Watching the time";
  public static readonly workBegan: string = "The clock began counting.";
  public static readonly startProgramCommand: string = "clock.startProgram";
  public static readonly startProgramTitle: string = "Start a program";
  public static readonly stopProgramCommand: string = "clock.stopProgram";
  public static readonly stopProgramTitle: string = "Stop the programs";
  public static readonly nodeVariable: string = "ELECTRON_RUN_AS_NODE";
  public static readonly evaluateArgument: string = "-e";
  public static readonly programScript: string = [
    "const child = require(\"node:child_process\").spawn(process.execPath, [\"-e\", \"setInterval(() => undefined, 1000)\"],",
    "{ detached: process.platform === \"win32\", stdio: \"ignore\", windowsHide: true });",
    "process.stdout.write(String(child.pid) + \"\\n\");",
    "if (process.argv.includes(\"exit\")) child.unref(); else setInterval(() => undefined, 1000);"
  ].join(" ");
  public static readonly exitArgument: string = "exit";
  public static readonly terminalArgument: string = "terminal";
  public static readonly lastingArgument: string = "lasting";
  public static readonly lastingKey: string = "clock-shell";
  public static readonly ptyPackage: string = "node-pty";
  public static readonly lastingScript: string = [
    "process.stdout.write(\"rea\" + \"dy\\n\");",
    "require(\"node:readline\").createInterface({ input: process.stdin }).on(\"line\", t => process.stdout.write(\"got:\" + t + \"\\n\"));"
  ].join(" ");
  public static readonly readyLine: string = "ready";
  public static readonly answerPrefix: string = "got:";
  public static readonly lineEnd: string = "\r";
  public static readonly beforeInput: string = "before";
  public static readonly afterInput: string = "after";
  public static readonly keySeparator: string = ",";
  public static readonly attachProgramCommand: string = "clock.attachProgram";
  public static readonly attachProgramTitle: string = "Attach to the lasting program";
  public static readonly lastingEndedMessage: string = "The clock's lasting program ended before it answered.";
  public static readonly terminalProgram: string = "node";
  public static readonly terminalColumns: number = 80;
  public static readonly terminalRows: number = 24;
  public static readonly deviceQuery: string = "\u001b[c";
  public static readonly deviceAnswer: string = "\u001b[?1;2c";
  public static readonly childLinePattern: RegExp = /(\d+)\r?\n/u;
  public static readonly programEndedMessage: string = "The clock's program ended before it named its child.";
  public static readonly stoppedMarker: string = "stopped";
  public static readonly partSuffix: string = ".part";
  public static readonly heldFileCodes: readonly string[] = ["EPERM", "EACCES", "EBUSY"];
  public static readonly renameAttempts: number = 40;
  public static readonly renameRetryDelay: number = 50;
  public static readonly abortEvent: string = "abort";
  public static readonly failureMarker: string = "fail-activation";
  public static readonly failureMessage: string = "The clock fixture was asked to fail its activation.";
}
