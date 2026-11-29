/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";

import "@noldova/context.core";

import { FolderCreation } from "../../../src/noldova.desktop.build/src/services/files/folder-creation.ts";
import { ProcessRunner } from "../../../src/noldova.desktop.build/src/services/processes/process-runner.ts";
import { Git } from "../../../src/noldova.desktop.build/src/services/repository/git.ts";
import { Resources } from "../../resources.ts";
import { RepositoryFiles } from "../../structure/repository-files.ts";
import { WindowDateCheck } from "../window-date-check.ts";
import { CheckResult } from "./fixtures/check-result.ts";

const COMPONENT = "src/noldova.desktop.window/src/app/components/clock/clock.component.ts";
const TEMPLATE = "src/noldova.desktop.window/src/app/components/clock/clock.component.html";
const STYLE = "src/noldova.desktop.window/src/app/components/clock/clock.component.css";
const DECLARATIONS = "src/noldova.desktop.window/src/api/index.d.ts";
const SPEC = "src/noldova.desktop.window/tests/app/components/clock/clock.component.spec.ts";
const RUNTIME = "src/noldova.desktop.runtime/src/services/clock.ts";

async function checkAsync(files: Readonly<Record<string, string>>): Promise<CheckResult> {
  const root = await FolderCreation.createTemporaryAsync("window-date-check-");
  try {
    for (const [file, text] of Object.entries(files)) {
      await mkdir(path.join(root, path.dirname(file)), { recursive: true });
      await writeFile(path.join(root, file), text);
    }
    const git = new Git(root, new ProcessRunner());
    await git.readOutputAsync(["init", "--quiet"]);
    const chunks: string[] = [];
    const output = new PassThrough();
    output.on("data", (t: Buffer) => chunks.push(t.toString()));
    const passed = await new WindowDateCheck(root, new RepositoryFiles(root, git)).runAsync(output);
    return new CheckResult(passed, chunks.join(""));
  }
  finally {
    await rm(root, { recursive: true, force: true });
  }
}

describe("WindowDateCheck", () => {
  it("accepts the window's dates through TimeFormatService, a type of Intl's options, another pipe, a style, the declarations' words and dates outside the window's source", async () => {
    const result = await checkAsync({
      [COMPONENT]: "const shown = this.times.time(at);\nconst options: Intl.DateTimeFormatOptions = { month: \"short\" };\n",
      [TEMPLATE]: "<time>{{ times.time(at) }}</time>\n<span>{{ zone | uppercase }} {{ at | dateTime }}</span>\n",
      [STYLE]: ".nol-clock::after { content: \"| date\"; }\n",
      [DECLARATIONS]: " * never with `toLocaleString`, `formatDate`, `DatePipe` or `Intl.DateTimeFormat`.\n",
      [SPEC]: "const time = new Intl.DateTimeFormat(undefined).format(at);\n",
      [RUNTIME]: "const time = new Date(at).toLocaleTimeString();\n"
    });

    assert.equal(result.passed, true, result.output);
    assert.ok(result.output.includes(Resources.formatWindowDateChecked(2)), result.output);
  });

  it("refuses each script line of the window's source that formats a date with Intl.DateTimeFormat, toLocale*String, formatDate or DatePipe, and each template line with the date pipe, naming its file and line", async () => {
    const result = await checkAsync({
      [COMPONENT]: [
        "const time = new Intl.DateTimeFormat(undefined, { hour: \"numeric\" });",
        "const kept = this.times.time(at);",
        "const day = new Date(at).toLocaleDateString();",
        "const clock = new Date(at).toLocaleTimeString ();",
        "const both = new Date(at).toLocaleString(\"en-GB\");",
        "const angular = formatDate(at, \"short\", \"en-US\");",
        "imports: [DatePipe],"
      ].join("\n"),
      [TEMPLATE]: "<time>{{ at | date: \"short\" }}</time>\n<time>{{ times.time(at) }}</time>\n<time>{{ at |date }}</time>\n"
    });

    assert.equal(result.passed, false);
    assert.deepEqual(result.output.split("\n").filter(t => t.startsWith(COMPONENT)), [1, 3, 4, 5, 6, 7].map(t => Resources.formatWindowDateFinding(COMPONENT, t).trimEnd()));
    assert.deepEqual(result.output.split("\n").filter(t => t.startsWith(TEMPLATE)), [1, 3].map(t => Resources.formatWindowDateFinding(TEMPLATE, t).trimEnd()));
  });
});
