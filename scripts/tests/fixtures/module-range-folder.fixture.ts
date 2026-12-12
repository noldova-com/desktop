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

import { FolderCreation } from "../../../src/noldova.desktop.build/src/services/files/folder-creation.ts";
import { StepRun } from "./step-run.ts";
import { WorkflowStepFixture } from "./workflow-step.fixture.ts";

export class ModuleRangeFolderFixture implements AsyncDisposable {
  public static readonly STEP: string = "Move to Noldova Desktop ${{ steps.choose.outputs.version }}";
  public static readonly CHOOSE_STEP: string = "Choose the Noldova Desktop version";

  private static readonly MANIFEST: string = "package.json";
  private static readonly SCRIPT: string = [
    "import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from \"node:fs\";",
    "import path from \"node:path\";",
    "const folder = import.meta.dirname;",
    "const registry = JSON.parse(readFileSync(path.join(folder, \"registry.json\"), \"utf8\"));",
    "const [command, ...rest] = process.argv.slice(2);",
    "const write = (name, version) => {",
    "  mkdirSync(path.join(\"node_modules\", name), { recursive: true });",
    "  writeFileSync(path.join(\"node_modules\", name, \"package.json\"), JSON.stringify({ name, version }));",
    "};",
    "if (command === \"view\") {",
    "  const [spec, field] = rest;",
    "  const at = spec.lastIndexOf(\"@\");",
    "  if ((registry.failing ?? []).includes(spec)) {",
    "    process.stderr.write(\"npm error code E500\\n\");",
    "    process.exit(1);",
    "  }",
    "  if (at <= 0 && !(spec in registry.versions)) {",
    "    process.stdout.write(JSON.stringify({ error: { code: \"E404\", summary: `No match found for ${spec}` } }));",
    "    process.stderr.write(\"npm error code E404\\n\");",
    "    process.exit(1);",
    "  }",
    "  const value = at > 0 ? (registry.fields[spec] ?? registry.fields[spec.slice(0, at)])?.[field] : registry.versions[spec];",
    "  process.stdout.write(value === undefined ? \"\" : JSON.stringify(value));",
    "}",
    "if (command === \"install\") {",
    "  const at = path.relative(realpathSync(path.dirname(folder)), realpathSync(process.cwd())).split(path.sep).join(\"/\") || \".\";",
    "  appendFileSync(path.join(folder, \"installs.txt\"), JSON.stringify([at, ...rest]) + \"\\n\");",
    "  const named = rest.filter(t => !t.startsWith(\"--\"));",
    "  for (const spec of named)",
    "    write(spec.slice(0, spec.lastIndexOf(\"@\")), spec.slice(spec.lastIndexOf(\"@\") + 1));",
    "  for (const [name, version] of Object.entries(registry.newest))",
    "    if (!named.some(t => t.slice(0, t.lastIndexOf(\"@\")) === name) && existsSync(path.join(\"node_modules\", name)))",
    "      write(name, version);",
    "  for (const [name, version] of Object.entries(registry.forced))",
    "    write(name, version);",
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

  public static async createAsync(files: Readonly<Record<string, object>>, registry: object): Promise<ModuleRangeFolderFixture> {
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
    const command = path.join(fixture.fake, "bin", "npm");
    await writeFile(command, `#!/bin/sh\nexec "${process.execPath}" "${path.join(fixture.fake, "npm.mjs")}" "$@"\n`);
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
    return (await readFile(path.join(this.fake, "installs.txt"), "utf8")).split("\n").filter(t => t.length > 0);
  }

  public async readVersionAsync(name: string, folder: string = "."): Promise<string> {
    const manifest: unknown = JSON.parse(await readFile(path.join(this.folder, folder, "node_modules", name, ModuleRangeFolderFixture.MANIFEST), "utf8"));
    return String(Reflect.get(Object(manifest), "version"));
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await rm(this.folder, { recursive: true, force: true });
  }
}
