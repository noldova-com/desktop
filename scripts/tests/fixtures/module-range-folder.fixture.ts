/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawnSync } from "node:child_process";
import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { FolderCreation } from "../../../src/noldova.desktop.build/src/services/files/folder-creation.ts";
import { ModuleRangeRegistryFixture } from "./module-range-registry.fixture.ts";
import { StepRun } from "./step-run.ts";
import { WorkflowStepFixture } from "./workflow-step.fixture.ts";

export class ModuleRangeFolderFixture implements AsyncDisposable {
  public static readonly STEP: string = "Move to Noldova Desktop ${{ steps.choose.outputs.version }}";
  public static readonly CHOOSE_STEP: string = "Choose the Noldova Desktop version";

  private static readonly MANIFEST: string = "package.json";
  private static readonly SCRIPT: string = [
    "import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from \"node:fs\";",
    "import path from \"node:path\";",
    "const folder = import.meta.dirname;",
    "const registry = JSON.parse(readFileSync(path.join(folder, \"registry.json\"), \"utf8\"));",
    "const [command, ...rest] = process.argv.slice(2);",
    "const write = (name, version, at = \".\") => {",
    "  mkdirSync(path.join(at, \"node_modules\", name), { recursive: true });",
    "  writeFileSync(path.join(at, \"node_modules\", name, \"package.json\"), JSON.stringify({ name, version }));",
    "};",
    "const read = file => JSON.parse(readFileSync(file, \"utf8\"));",
    "const has = (name, at = \".\") => existsSync(path.join(at, \"node_modules\", name));",
    "if (command === \"view\") {",
    "  const [spec, field] = rest;",
    "  const value = registry.fields[spec.slice(0, spec.lastIndexOf(\"@\"))]?.[field];",
    "  process.stdout.write(value === undefined ? \"\" : JSON.stringify(value));",
    "}",
    "if (command === \"install\") {",
    "  const at = path.relative(realpathSync(path.dirname(folder)), realpathSync(process.cwd())).split(path.sep).join(\"/\") || \".\";",
    "  appendFileSync(path.join(folder, \"installs.txt\"), JSON.stringify([at, ...rest]) + \"\\n\");",
    "  const named = rest.filter(t => !t.startsWith(\"--\"));",
    "  if (named.some(t => registry.failing.includes(t.slice(0, t.lastIndexOf(\"@\"))))) {",
    "    process.stdout.write(\"npm error code ERESOLVE\\n\");",
    "    process.exit(1);",
    "  }",
    "  for (const spec of named)",
    "    write(spec.slice(0, spec.lastIndexOf(\"@\")), spec.slice(spec.lastIndexOf(\"@\") + 1));",
    "  for (const [name, version] of Object.entries(registry.newest))",
    "    if (!named.some(t => t.slice(0, t.lastIndexOf(\"@\")) === name) && existsSync(path.join(\"node_modules\", name)))",
    "      write(name, version);",
    "  for (const [name, version] of Object.entries(registry.forced))",
    "    write(name, version);",
    "  for (const workspace of read(\"package.json\").workspaces ?? []) {",
    "    const manifest = read(path.join(workspace, \"package.json\"));",
    "    const pins = { ...manifest.dependencies, ...manifest.devDependencies };",
    "    for (const [name, version] of Object.entries(registry.newest))",
    "      if (pins[name] === undefined && has(name, workspace))",
    "        write(name, version, workspace);",
    "    for (const name of named.map(t => t.slice(0, t.lastIndexOf(\"@\"))).filter(t => pins[t] === undefined))",
    "      rmSync(path.join(workspace, \"node_modules\", name), { recursive: true, force: true });",
    "    for (const [name, version] of Object.entries(pins))",
    "      if (!has(name) || read(path.join(\"node_modules\", name, \"package.json\")).version !== version)",
    "        write(name, version, workspace);",
    "      else",
    "        rmSync(path.join(workspace, \"node_modules\", name), { recursive: true, force: true });",
    "  }",
    "}"
  ].join("\n");

  private static readonly COMMAND: string = [
    "import { appendFileSync } from \"node:fs\";",
    "const parts = t => t.split(\".\").map(Number);",
    "const below = (a, b) => { const [x, y] = [parts(a), parts(b)]; const i = x.findIndex((t, n) => t !== y[n]); return i >= 0 && x[i] < y[i]; };",
    "const [command, folder] = process.argv.slice(2);",
    "const published = [JSON.parse(process.env.PUBLISHED_VERSIONS)].flat();",
    "const inside = published.filter(t => !below(t, \"0.0.10\") && below(t, \"0.1.0\"));",
    "const newest = inside.reduce((a, t) => a === null || below(a, t) ? t : a, null);",
    "if (command !== \"module-range\" || folder !== \"src/notes\" || newest === null) {",
    "  process.stdout.write(\"::error::No published version is inside >=0.0.10 <0.1.0.\\n\");",
    "  process.exit(1);",
    "}",
    "process.stdout.write(`The range >=0.0.10 <0.1.0 holds ${inside.length} published versions; the newest is ${newest}.\\n`);",
    "appendFileSync(process.env.GITHUB_OUTPUT, `range=>=0.0.10 <0.1.0\\nversion=${newest}\\n`);"
  ].join("\n");

  public readonly folder: string;
  private readonly fake: string;

  private constructor(folder: string) {
    this.folder = folder;
    this.fake = path.join(folder, "fake-npm");
  }

  public static async createAsync(files: Readonly<Record<string, object>>, registry: ModuleRangeRegistryFixture): Promise<ModuleRangeFolderFixture> {
    const fixture = new ModuleRangeFolderFixture(await FolderCreation.createTemporaryAsync("module-range-"));
    for (const [file, content] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(fixture.folder, file)), { recursive: true });
      await writeFile(path.join(fixture.folder, file), JSON.stringify(content));
    }
    spawnSync("git", ["init", "--quiet"], { cwd: fixture.folder });
    const manifests = Object.keys(files).filter(t => path.basename(t) === ModuleRangeFolderFixture.MANIFEST && !t.split("/").includes("node_modules"));
    spawnSync("git", ["add", ...manifests], { cwd: fixture.folder });
    await mkdir(path.join(fixture.fake, "bin"), { recursive: true });
    await writeFile(path.join(fixture.fake, "npm.mjs"), ModuleRangeFolderFixture.SCRIPT);
    await writeFile(path.join(fixture.fake, "registry.json"), JSON.stringify(registry));
    await writeFile(path.join(fixture.fake, "installs.txt"), "");
    await writeFile(path.join(fixture.fake, "views.txt"), "");
    for (const [name, answer] of registry.published)
      await fixture.writeAnswerAsync("published", name, answer);
    for (const name of registry.failing)
      await fixture.writeAnswerAsync("failing", name, "");
    const command = path.join(fixture.fake, "bin", "npm");
    await writeFile(command, fixture.formatCommand());
    await chmod(command, 0o755);
    return fixture;
  }

  public async runAsync(version: string): Promise<StepRun> {
    const result = await WorkflowStepFixture.runAsync(WorkflowStepFixture.readRun("module-range.yml", ModuleRangeFolderFixture.STEP), this.folder,
      path.join(this.fake, "bin"), { VERSION: version });
    return new StepRun(result.status, result.output);
  }

  public async chooseAsync(): Promise<StepRun> {
    const services = path.join(this.folder, "desktop.build", "package", "services");
    await mkdir(services, { recursive: true });
    await writeFile(path.join(services, "release-command-line.js"), ModuleRangeFolderFixture.COMMAND);
    await writeFile(path.join(services, "package.json"), JSON.stringify({ type: "module" }));
    const output = path.join(this.fake, "output.txt");
    await writeFile(output, "");
    const result = await WorkflowStepFixture.runAsync(WorkflowStepFixture.readRun("module-range.yml", ModuleRangeFolderFixture.CHOOSE_STEP), this.folder,
      path.join(this.fake, "bin"), { GITHUB_OUTPUT: output, MODULE: "src/notes" });
    return new StepRun(result.status, `${result.output}${result.errors}`);
  }

  public async readOutputAsync(): Promise<string> {
    return await readFile(path.join(this.fake, "output.txt"), "utf8");
  }

  public async readInstallsAsync(): Promise<readonly string[]> {
    return await this.readLinesAsync("installs.txt");
  }

  public async readViewsAsync(): Promise<readonly string[]> {
    return await this.readLinesAsync("views.txt");
  }

  public async readManifestAsync(folder: string): Promise<string> {
    return await readFile(path.join(this.folder, folder, ModuleRangeFolderFixture.MANIFEST), "utf8");
  }

  public async readVersionAsync(name: string, folder: string = "."): Promise<string> {
    const version = JsonReader.parse(await readFile(path.join(this.folder, folder, "node_modules", name, ModuleRangeFolderFixture.MANIFEST), "utf8")).readValue("version");
    if (!Object.isString(version))
      throw new Error(`The manifest of ${name} gives no version.`);
    return version;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await rm(this.folder, { recursive: true, force: true });
  }

  private formatCommand(): string {
    return [
      "#!/bin/sh",
      `fake="${this.fake}"`,
      "name=\"${2%@>=0.0.0}\"",
      "if [ \"$*\" != \"view $name@>=0.0.0 name version dependencies peerDependencies --json\" ]; then",
      `  exec "${process.execPath}" "$fake/npm.mjs" "$@"`,
      "fi",
      "echo \"$2\" >> \"$fake/views.txt\"",
      "if [ -f \"$fake/failing/$name\" ]; then",
      "  echo \"npm error code E500\" >&2",
      "  exit 1",
      "fi",
      "if [ ! -f \"$fake/published/$name\" ]; then",
      "  echo \"npm error code E404\" >&2",
      "  exit 1",
      "fi",
      "while IFS= read -r line; do echo \"$line\"; done < \"$fake/published/$name\"",
      ""
    ].join("\n");
  }

  private async writeAnswerAsync(kind: string, name: string, answer: string): Promise<void> {
    const file = path.join(this.fake, kind, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `${answer}\n`);
  }

  private async readLinesAsync(file: string): Promise<readonly string[]> {
    return (await readFile(path.join(this.fake, file), "utf8")).split("\n").filter(t => t.length > 0);
  }
}
