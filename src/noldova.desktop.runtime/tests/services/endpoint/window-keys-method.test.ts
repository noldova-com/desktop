/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FailureCode, QualifiedName, Request, type Response, ShellMethods, WindowKeyList } from "@noldova/desktop.protocol";
import { RuntimeBuild } from "@noldova/desktop.runtime";

import { ModuleSourceFixture } from "../../fixtures/module-source.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";

@TestClass
export class WindowKeysMethodTests {
  private static readonly ECHO: QualifiedName = new QualifiedName("watch", "echo");
  private static readonly PART: string = [
    "export class RuntimePart {",
    "  async activateAsync(context) {",
    "    const kept = new Set([\"main\", \"window-a\", \"window-gone\"]);",
    "    const heard = [];",
    "    let settle = () => undefined;",
    "    let settled = Promise.resolve();",
    "    context.onWindowKeys(keys => {",
    "      heard.push([...keys].sort().join(\",\"));",
    "      settled = new Promise(resolve => { settle = resolve; }).then(() => {",
    "        for (const key of [...kept])",
    "          if (!keys.has(key))",
    "            kept.delete(key);",
    "      });",
    "      return settled;",
    "    });",
    "    context.registerMethod(`${context.moduleId}.echo`, { handleAsync: async request => {",
    "      if (request.windowKey !== null)",
    "        kept.add(request.windowKey);",
    "      if (request.payload?.settle === true) {",
    "        settle();",
    "        await settled;",
    "      }",
    "      return { kept: [...kept].sort(), heard: [...heard] };",
    "    } });",
    "  }",
    String.empty,
    "  async deactivateAsync() {",
    "  }",
    "}",
    String.empty
  ].join("\n");

  @TestMethod
  public letsAPartDropWhatItKeptUnderAWindowForgottenWhileTheRuntimeWasDown(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("watch", WindowKeysMethodTests.PART)]));
      const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      mainProcess.sendMessages(
        new Request("main:1", ShellMethods.windowKeys, new WindowKeyList(["main", "window-a"]).toJson()),
        new Request("main:2", WindowKeysMethodTests.ECHO, { settle: true }));
      const answers = await RuntimeHostFixture.readResponsesAsync(mainProcess, 2);

      Assert.areEqual("null", WindowKeysMethodTests.describe(answers.get("main:1")));
      Assert.areEqual("{\"kept\":[\"main\",\"window-a\"],\"heard\":[\"main,window-a\"]}", WindowKeysMethodTests.describe(answers.get("main:2")));
    });
  }

  @TestMethod
  public keepsTheKeyOfAWindowOpenedWhileTheKeysWereOnTheirWay(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("watch", WindowKeysMethodTests.PART)]));
      const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      mainProcess.sendMessages(
        new Request("main:1", ShellMethods.windowKeys, new WindowKeyList(["main", "window-a"]).toJson()),
        new Request("main:2", WindowKeysMethodTests.ECHO, null, undefined, 7, 1, "window-new"),
        new Request("main:3", WindowKeysMethodTests.ECHO, { settle: true }));
      const answers = await RuntimeHostFixture.readResponsesAsync(mainProcess, 3);

      Assert.areEqual(
        "{\"kept\":[\"main\",\"window-a\",\"window-new\"],\"heard\":[\"main,window-a\"]}",
        WindowKeysMethodTests.describe(answers.get("main:3")));
    });
  }

  @TestMethod
  public keepsTheKeyOfAWindowWhoseRequestArrivedBeforeTheKeys(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("watch", WindowKeysMethodTests.PART)]));
      const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      mainProcess.sendMessages(
        new Request("main:1", WindowKeysMethodTests.ECHO, null, undefined, 7, 1, "window-new"),
        new Request("main:2", ShellMethods.windowKeys, new WindowKeyList(["main", "window-a"]).toJson()),
        new Request("main:3", WindowKeysMethodTests.ECHO, { settle: true }));
      const answers = await RuntimeHostFixture.readResponsesAsync(mainProcess, 3);

      Assert.areEqual(
        "{\"kept\":[\"main\",\"window-a\",\"window-new\"],\"heard\":[\"main,window-a,window-new\"]}",
        WindowKeysMethodTests.describe(answers.get("main:3")));
    });
  }

  @TestMethod
  public dropsNothingUntilTheMainProcessSendsTheKeysAndTakesThemOnlyFromIt(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("watch", WindowKeysMethodTests.PART)]));
      const { connection: cli } = await fixture.handshakeAsync("cli", RuntimeBuild.identity);
      const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      cli.sendMessages(
        new Request("cli:1", ShellMethods.windowKeys, new WindowKeyList(["main"]).toJson()),
        new Request("cli:2", WindowKeysMethodTests.ECHO, { settle: true }));
      const fromCli = await RuntimeHostFixture.readResponsesAsync(cli, 2);
      mainProcess.sendMessages(
        new Request("main:1", ShellMethods.windowKeys, new WindowKeyList(["main"]).toJson(), undefined, 3, 1, "main"),
        new Request("main:2", ShellMethods.windowKeys, { keys: [" "] }),
        new Request("main:3", WindowKeysMethodTests.ECHO, { settle: true }));
      const fromMain = await RuntimeHostFixture.readResponsesAsync(mainProcess, 3);

      Assert.areEqual(FailureCode.Unauthorized, fromCli.get("cli:1")?.failure?.code);
      Assert.areEqual("{\"kept\":[\"main\",\"window-a\",\"window-gone\"],\"heard\":[]}", WindowKeysMethodTests.describe(fromCli.get("cli:2")));
      Assert.areEqual(FailureCode.Unauthorized, fromMain.get("main:1")?.failure?.code);
      Assert.areEqual(FailureCode.InvalidParams, fromMain.get("main:2")?.failure?.code);
      Assert.areEqual("{\"kept\":[\"main\",\"window-a\",\"window-gone\"],\"heard\":[]}", WindowKeysMethodTests.describe(fromMain.get("main:3")));
    });
  }

  private static describe(response: Response | undefined): string {
    return JSON.stringify(response?.payload ?? null);
  }
}
