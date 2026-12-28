/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";
import { text } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import "@noldova/context.core";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { PackageBundle } from "../../../src/services/packaging/package-bundle.js";
import { PackageCode } from "../../../src/services/packaging/package-code.js";
import { StageBundle } from "../../../src/services/packaging/stage-bundle.js";
import { TemporaryFolderFixture } from "../../fixtures/temporary-folder.fixture.js";

@TestClass
export class StageBundleTests {
  private static readonly UP: string = "node_modules/@noldova/up";
  private static readonly DOWN: string = "node_modules/@noldova/down";
  private static readonly UP_FILES: ReadonlyMap<string, string> = new Map([
    ["package.json", "{ \"name\": \"@noldova/up\", \"type\": \"module\", \"exports\": { \".\": { \"types\": \"./api/index.d.ts\", \"default\": \"./api/index.js\" }, \"./package.json\": \"./package.json\" }, \"bin\": { \"up\": \"./start.js\" } }"],
    ["api/index.js", "/**\n * @license\n * Made-up licence.\n */\nexport { Kept } from \"../services/kept.js\";\nexport { Places } from \"../services/places.js\";\nexport { Work } from \"../services/work.js\";\n"],
    ["services/kept.js", "/**\n * @license\n * Made-up licence.\n */\nexport class Kept {\n  static count = 0;\n}\n"],
    ["services/places.js", "import path from \"node:path\";\nexport class Places {\n  static url = import.meta.url;\n  static filename = import.meta.filename;\n  static folder = import.meta.dirname;\n  static isMain = import.meta.main;\n  static text = path.basename(\"import.meta.url\");\n}\n"],
    ["services/work.js", "import { Worker } from \"node:worker_threads\";\nimport { Kept } from \"./kept.js\";\nimport { extension } from \"../resources.js\";\nexport class Work {\n  static run() {\n    Kept.count += 1;\n    return new Promise((done, fail) => new Worker(new URL(`./count.worker${extension}`, import.meta.url)).once(\"message\", done).once(\"error\", fail));\n  }\n}\n"],
    ["services/count.worker.js", "import { parentPort } from \"node:worker_threads\";\nimport { Kept } from \"./kept.js\";\nimport { Places } from \"./places.js\";\nKept.count += 5;\nparentPort.postMessage(`${Kept.count} ${Places.isMain}`);\n"],
    ["services/i-shape.js", "/**\n * @license\n * Made-up licence.\n */\nexport {};\n//# sourceMappingURL=i-shape.js.map\n"],
    ["services/i-shape.js.map", "{}"],
    ["services/page.js", "window.name = \"page\";\n"],
    ["services/preload.cjs", "require(\"electron\");\n"],
    ["resources.js", "export const extension = \".js\";\n"],
    ["start.js", "#!/usr/bin/env node\nimport { Kept } from \"./services/kept.js\";\nif (import.meta.main)\n  console.log(`started ${Kept.count} ${import.meta.url.endsWith(\"/up/start.js\")}`);\nexport const started = Kept;\n"],
    ["data.json", "{}"]
  ]);

  @TestMethod
  public async waitsForTheOtherPackagesWhenOneFailsAsync(): Promise<void> {
    await using stage = await StageBundleTests.createStageAsync(new Map([[StageBundleTests.DOWN, new Map([["package.json", "{"], ["index.js", "export {};\n"]])], [StageBundleTests.UP, StageBundleTests.UP_FILES]]));

    await Assert.throwsAsync(() => StageBundleTests.bundleAsync(stage.path), JsonException);

    Assert.isTrue((await readFile(path.join(stage.path, StageBundleTests.UP, "start.js"), "utf8")).includes("source-stacks.mjs"));
  }

  @TestMethod
  public async bundlesAPackageOnceAndKeepsWhatIsReachedByAPath(): Promise<void> {
    await using stage = await StageBundleTests.createStageAsync(new Map([[StageBundleTests.UP, StageBundleTests.UP_FILES]]));

    const output = await StageBundleTests.bundleAsync(stage.path);
    const left = await StageBundleTests.listAsync(stage.path, StageBundleTests.UP);
    const answer = await StageBundleTests.runAsync(stage.path, "import { realpathSync } from \"node:fs\"; import path from \"node:path\"; import { Kept, Places, Work } from \"@noldova/up\"; "
      + "const folder = realpathSync(\"node_modules/@noldova/up/services\"); "
      + "console.log(await Work.run(), Kept.count, Kept.name, Places.isMain, Places.text, Places.url.endsWith(\"/up/services/places.js\"), Places.filename === path.join(folder, \"places.js\"), Places.folder === folder);");
    const started = await promisify(execFile)(process.execPath, [path.join(stage.path, StageBundleTests.UP, "start.js")]);

    Assert.isTrue(/^Bundled @noldova\/up: 10 code files are now \d+\.\n$/u.test(output));
    Assert.areEqual("5 false 1 Kept false import.meta.url true true true", answer);
    Assert.areEqual("started 0 true\n", started.stdout);
    Assert.areEqual(JSON.stringify(["api/index.js", "data.json", "package.json", "services/count.worker.js", "services/page.js", "services/places.js", "services/preload.cjs", "services/work.js", "start.js"]),
      JSON.stringify(left.filter(t => !t.endsWith(".map") && !path.basename(t).startsWith("chunk-"))));
    Assert.areEqual("window.name = \"page\";\n", await readFile(path.join(stage.path, StageBundleTests.UP, "services/page.js"), "utf8"));
    Assert.isTrue((await StageBundleTests.readCodeAsync(stage.path, StageBundleTests.UP)).includes("Made-up licence."));
  }

  @TestMethod
  public async bundlesAStageThatIsReachedThroughALink(): Promise<void> {
    await using stage = await StageBundleTests.createStageAsync(new Map([[StageBundleTests.UP, StageBundleTests.UP_FILES]]));
    await using other = await TemporaryFolderFixture.createAsync("stage-bundle-link-");
    const link = path.join(other.path, "stage");
    await symlink(stage.path, link, "junction");

    const output = await StageBundleTests.bundleAsync(link);
    const answer = await StageBundleTests.runAsync(link, "import { Kept, Places, Work } from \"@noldova/up\"; console.log(await Work.run(), Kept.count, Places.url.endsWith(\"/up/services/places.js\"));");

    Assert.isTrue(/^Bundled @noldova\/up: 10 code files are now \d+\.\n$/u.test(output), output);
    Assert.areEqual("5 false 1 true", answer);
  }

  @TestMethod
  public async keepsOneCopyOfAPackageThatOthersUse(): Promise<void> {
    await using stage = await StageBundleTests.createStageAsync(new Map([[StageBundleTests.UP, StageBundleTests.UP_FILES], [StageBundleTests.DOWN, new Map([
      ["package.json", "{ \"name\": \"@noldova/down\", \"type\": \"module\", \"exports\": \"./index.js\" }"],
      ["index.js", "import { add } from \"./add.js\";\nexport { add };\n"],
      ["add.js", "import { Kept } from \"@noldova/up\";\nexport const add = value => { Kept.count += 1; return value instanceof Kept; };\n"]
    ])], ["node_modules/@noldova/data", new Map([["package.json", "{ \"name\": \"@noldova/data\" }"]])]]));

    const output = await StageBundleTests.bundleAsync(stage.path);

    Assert.isFalse(output.includes("@noldova/data"), output);

    Assert.areEqual("true 1", await StageBundleTests.runAsync(stage.path, "import { add } from \"@noldova/down\"; import { Kept } from \"@noldova/up\"; console.log(add(new Kept()), Kept.count);"));
  }

  @TestMethod
  public async namesTheSourceLineInAnErrorsStack(): Promise<void> {
    await using stage = await StageBundleTests.createStageAsync(new Map([[StageBundleTests.UP, new Map([
      ["package.json", "{ \"name\": \"@noldova/up\", \"type\": \"module\", \"exports\": \"./index.js\" }"],
      ["index.js", "export { fail } from \"./fail.js\";\n"],
      ["fail.js", "export function fail() {\n    throw new Error(\"made up\");\n}\n//# sourceMappingURL=fail.js.map\n"],
      ["fail.js.map", "{\"version\":3,\"file\":\"fail.js\",\"sourceRoot\":\"\",\"sources\":[\"src/fail.ts\"],\"names\":[],\"mappings\":\"AAKA;IACE\"}"]
    ])]]));

    await StageBundleTests.bundleAsync(stage.path);
    const code = "import { fail } from \"@noldova/up\"; try { fail(); } catch (error) { console.log(error.stack.split(\"\\n\").slice(0, 2).join(\"|\")); }";
    const mapped = await StageBundleTests.runAsync(stage.path, code);
    await writeFile(path.join(stage.path, StageBundleTests.UP, "index.js.map"), "{");
    const plain = await StageBundleTests.runAsync(stage.path, code);

    Assert.isTrue(/^Error: made up\| {4}at fail \(file:\/\/.*\/up\/src\/fail\.ts:7:\d+\)$/u.test(mapped), mapped);
    Assert.isTrue(/^Error: made up\| {4}at fail \(file:\/\/.*\/up\/index\.js:\d+:\d+\)$/u.test(plain), plain);
  }

  @TestMethod
  public async leavesAPackageItCannotFollowAndSaysWhy(): Promise<void> {
    const manifest = "{ \"name\": \"@noldova/up\", \"type\": \"module\", \"exports\": \"./index.js\" }";

    await StageBundleTests.checkLeftAsync(new Map([["package.json", "{ \"name\": \"@noldova/up\" }"], ["index.js", "export const a = 1;\n"]]), "its package.json names no exports, so other code may import any of its files");
    await StageBundleTests.checkLeftAsync(new Map([["package.json", manifest], ["other.js", "export const a = 1;\n"]]), "its package.json exports files it doesn't hold: index.js");
    await StageBundleTests.checkLeftAsync(new Map([["package.json", manifest], ["index.js", "export const a = t => import(`./${t}`);\n"]]),
      "the build can't follow how these files find others at run time: index.js");
    for (const name of ["`./${t}.worker.js`", "`${t}.js?v=1`", "\"./\" + t + \".worker.js\""])
      await StageBundleTests.checkLeftAsync(new Map([["package.json", manifest], ["index.js", `export const a = t => new URL(${name}, "file:///");\n`]]),
        "the build can't follow how these files find others at run time: index.js");
    await StageBundleTests.checkLeftAsync(new Map([["package.json", manifest.replace("\"./index.js\"", "{ \".\": \"./index.js\", \"./services/*\": \"./services/*\" }")],
      ["index.js", "export const a = 1;\n"], ["services/own.js", "export const b = 1;\n"]]), "its package.json exports code files by a pattern: services/*");
    await StageBundleTests.checkLeftAsync(new Map([["package.json", manifest], ["index.js", "export { a } from \"./gone.js\";\n"]]), "its code can't be bundled: ");
    await StageBundleTests.checkLeftAsync(new Map([["package.json", manifest], ["index.js", "import \"./own.js\";\n"], ["own.js", "globalThis.own = 1;\n"]]),
      "other code imports files that must stay as they are: own.js", new Set([`${StageBundleTests.UP}/own.js`]));
  }

  @TestMethod
  public async keepsAFileInItsPlaceHoweverItsNameIsWrittenAndWhicheverPackageNamesIt(): Promise<void> {
    const names = ["\"./a.worker\" + end", "`./b.worker${end}`", "\"./c.worker.js?v=1\"", "'./d.worker.js#e'", "\"/deep/f.worker.js\""];
    const workers = ["a", "b", "c", "d", "f", "other", "plain"].map(t => `${t}.worker.js`);
    await using stage = await StageBundleTests.createStageAsync(new Map([[StageBundleTests.UP, new Map([
      ["package.json", "{ \"name\": \"@noldova/up\", \"type\": \"module\", \"exports\": { \".\": \"./index.js\", \"./data/*\": \"./data/*.json\" } }"],
      ["index.js", `${workers.map((t, index) => `import { value as v${index} } from "./${t}";\n`).join(String.empty)}export const all = [${workers.map((_, index) => `v${index}`).join(", ")}];\nexport const names = end => [${names.join(", ")}];\n`],
      ...workers.map((t, index) => [t, `import { shared } from "./shared.js";\nexport const value = shared + ${index};\n`] as const),
      ["shared.js", "export const shared = 1;\n"]
    ])], [StageBundleTests.DOWN, new Map([["package.json", "{ \"name\": \"@noldova/down\", \"type\": \"module\", \"exports\": \"./index.js\" }"], ["index.js", "export const start = \"up/other.worker.js\";\n"]])]]));

    const output = await StageBundleTests.bundleAsync(stage.path);
    const kept = (await StageBundleTests.listAsync(stage.path, StageBundleTests.UP)).filter(t => t.endsWith(".worker.js"));

    Assert.isTrue(output.includes("Bundled @noldova/up: 9 code files are now "), output);
    Assert.areEqual(JSON.stringify(workers.filter(t => t !== "plain.worker.js")), JSON.stringify(kept));
    Assert.areEqual("1,2,3,4,5,6,7", await StageBundleTests.runAsync(stage.path, "import { all } from \"@noldova/up\"; console.log(all.join());"));
  }

  @TestMethod
  public async keepsTwoFilesThatOnlyImportEachOther(): Promise<void> {
    await using stage = await StageBundleTests.createStageAsync(new Map([[StageBundleTests.UP, new Map([
      ["package.json", "{ \"name\": \"@noldova/up\", \"type\": \"module\", \"exports\": { \".\": \"./index.js\", \"./old\": null } }"],
      ["index.js", "export const a = 1;\n"],
      ["left.js", "import { right } from \"./right.js\";\nexport const left = () => right;\n"],
      ["right.js", "import { left } from \"./left.js\";\nexport const right = () => left;\n"]
    ])]]));

    await StageBundleTests.bundleAsync(stage.path);

    Assert.areEqual("function", await StageBundleTests.runAsync(stage.path, "const { left } = await import(\"./node_modules/@noldova/up/left.js\"); console.log(typeof left());"));
  }

  @TestMethod
  public async loadsTheStacksInNoContextPackageSinceTheStacksUseThem(): Promise<void> {
    const files = new Map([["package.json", "{ \"name\": \"@noldova/context.sample\", \"type\": \"module\", \"exports\": \"./index.js\" }"], ["index.js", "export const a = 1;\n"]]);
    await using stage = await StageBundleTests.createStageAsync(new Map([["node_modules/@noldova/context.sample", files]]));

    await StageBundleTests.bundleAsync(stage.path);

    Assert.isFalse((await StageBundleTests.readCodeAsync(stage.path, "node_modules/@noldova/context.sample")).includes("source-stacks"));
    Assert.areEqual("1", await StageBundleTests.runAsync(stage.path, "import { a } from \"@noldova/context.sample\"; console.log(a);"));
  }

  @TestMethod
  public followsAnImportOfAFileThatIsNotCode(): void {
    const code = new PackageCode(new Map([["index.js", "import data from \"./data.json\";"]]), new Map([["index.js", ["data.json"]]]), ["index.js"], new Set());

    Assert.areEqual(JSON.stringify(["index.js", "data.json"]), JSON.stringify([...code.reach(code.listEntries())]));
  }

  @TestMethod
  public refusesABundleThatHoldsAFileTwiceOrLosesAnEntry(): void {
    const input = { bytes: 1, imports: [] };
    const output = { bytes: 1, imports: [], exports: [] };
    const held = { bytesInOutput: 1 };

    const copied = Assert.throws(() => PackageBundle.verify("@noldova/up", { inputs: { "a.js": input }, outputs: { "a.js": { ...output, inputs: { "a.js": held } }, "b.js": { ...output, inputs: { "a.js": held, "../other/c.js": held } } } }, []),
      BuildException);
    const lost = Assert.throws(() => PackageBundle.verify("@noldova/up", { inputs: { "a.js": input }, outputs: { "a.js": { ...output, inputs: { "a.js": held } } } }, ["a.js", "worker.js"]), BuildException);

    Assert.areEqual("@noldova/up's bundle must hold each of the package's own files once, but holds a second copy or another package's file: a.js, ../other/c.js.", copied.message);
    Assert.areEqual("@noldova/up's bundle lacks files that are started or read by their path: worker.js.", lost.message);
  }

  @TestMethod
  public async bundlesNothingInAStageWithoutTheCompanysPackages(): Promise<void> {
    await using stage = await TemporaryFolderFixture.createAsync("stage-bundle-");

    Assert.areEqual(String.empty, await StageBundleTests.bundleAsync(stage.path));
  }

  private static async checkLeftAsync(files: ReadonlyMap<string, string>, reason: string, unpacked: ReadonlySet<string> = new Set()): Promise<void> {
    await using stage = await StageBundleTests.createStageAsync(new Map([[StageBundleTests.UP, files]]));

    const output = await StageBundleTests.bundleAsync(stage.path, unpacked);

    Assert.isTrue(output.startsWith(`Left @noldova/up's ${files.size - 1} code files as they are: ${reason}`), output);
    for (const [file, content] of files)
      Assert.areEqual(content, await readFile(path.join(stage.path, StageBundleTests.UP, file), "utf8"));
  }

  private static async createStageAsync(packages: ReadonlyMap<string, ReadonlyMap<string, string>>): Promise<TemporaryFolderFixture> {
    const stage = await TemporaryFolderFixture.createAsync("stage-bundle-");
    for (const [folder, files] of packages)
      for (const [file, content] of files) {
        await mkdir(path.dirname(path.join(stage.path, folder, file)), { recursive: true });
        await writeFile(path.join(stage.path, folder, file), content);
      }
    return stage;
  }

  private static async bundleAsync(stage: string, unpacked: ReadonlySet<string> = new Set()): Promise<string> {
    const output = new PassThrough();
    await StageBundle.bundleAsync(stage, unpacked, output);
    output.end();
    for (const name of ["core", "exceptions", "json"].map(t => `context.${t}`))
      if (!existsSync(path.join(stage, "node_modules", "@noldova", name)))
        await cp(path.dirname(fileURLToPath(import.meta.resolve(`@noldova/${name}/package.json`))), path.join(stage, "node_modules", "@noldova", name), { recursive: true });
    return await text(output);
  }

  private static async listAsync(stage: string, folder: string): Promise<readonly string[]> {
    return (await readdir(path.join(stage, folder), { recursive: true, withFileTypes: true })).filter(t => t.isFile())
      .map(t => path.relative(path.join(stage, folder), path.join(t.parentPath, t.name)).split(path.sep).join("/")).sort();
  }

  private static async readCodeAsync(stage: string, folder: string): Promise<string> {
    const texts: string[] = [];
    for (const file of (await StageBundleTests.listAsync(stage, folder)).filter(t => t.endsWith(".js")))
      texts.push(await readFile(path.join(stage, folder, file), "utf8"));
    return texts.join("\n");
  }

  private static async runAsync(stage: string, code: string): Promise<string> {
    await writeFile(path.join(stage, "try.mjs"), code);
    return (await promisify(execFile)(process.execPath, ["try.mjs"], { cwd: stage })).stdout.trim();
  }
}
