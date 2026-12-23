/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import {
  QualifiedName, Request, type Response, SettingKey, SettingValue, ShellEvents, ShellMethods, StopPolicy, StopRequest, UpdateReady, UpdateRequest
} from "@noldova/desktop.protocol";
import { RuntimeBuild, ServerSettings } from "@noldova/desktop.runtime";

import { HeldTerminalMethods } from "../../../src/models/held-terminal-methods.js";
import { HeldTerminalName } from "../../../src/models/held-terminal-name.js";
import { HeldTerminalStart } from "../../../src/models/held-terminal-start.js";
import { RequestContext } from "../../../src/models/request-context.js";
import { TerminalHostOptions } from "../../../src/models/terminal-host-options.js";
import { TerminalHost } from "../../../src/services/terminal-host/terminal-host.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { HeldTerminalEnderFixture } from "../../fixtures/held-terminal-ender.fixture.js";
import { HeldTerminalLinkFixture } from "../../fixtures/held-terminal-link.fixture.js";
import type { RawConnectionFixture } from "../../fixtures/raw-connection.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";
import { UpdateBarrierFixture } from "../../fixtures/update-barrier.fixture.js";

@TestClass
export class LastingTerminalsStopTests {
  private static readonly KEEP: SettingKey = new SettingKey(QualifiedName.parse("desktop.keepTerminalsOnQuit"), null, RuntimeHostFixture.DEVICE);

  @TestMethod
  public endsTheLastingPseudoTerminalsAndTheTerminalHostOnAQuit(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const terminals = await LastingTerminalsStopTests.holdAsync(fixture);

      await LastingTerminalsStopTests.quitAsync(fixture, false);
      await host.waitForStopAsync();
      await terminals.waitForStopAsync();
      const listed = await LastingTerminalsStopTests.callAsync(terminals, HeldTerminalMethods.list, { module: "notes" });

      Assert.areEqual(0, Array.isArray(listed) ? listed.length : -1);
    });
  }

  @TestMethod
  public keepsTheLastingPseudoTerminalsOnAQuitWhenTheSettingKeepsThem(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const terminals = await LastingTerminalsStopTests.holdAsync(fixture);

      await LastingTerminalsStopTests.quitAsync(fixture, true);
      await host.waitForStopAsync();
      const listed = await LastingTerminalsStopTests.callAsync(terminals, HeldTerminalMethods.list, { module: "notes" });
      terminals.requestStop();
      await terminals.waitForStopAsync();

      Assert.areEqual(1, Array.isArray(listed) ? listed.length : -1);
    });
  }

  @TestMethod
  public endsTheLastingPseudoTerminalsOnTheAppsOwnQuit(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const terminals = await LastingTerminalsStopTests.holdAsync(fixture);

      await LastingTerminalsStopTests.quitAppAsync(fixture, false);
      await host.waitForStopAsync();
      await terminals.waitForStopAsync();
      const listed = await LastingTerminalsStopTests.callAsync(terminals, HeldTerminalMethods.list, { module: "notes" });

      Assert.areEqual(0, Array.isArray(listed) ? listed.length : -1);
    });
  }

  @TestMethod
  public keepsTheLastingPseudoTerminalsOnTheAppsOwnQuitWhenTheSettingKeepsThem(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const terminals = await LastingTerminalsStopTests.holdAsync(fixture);

      await LastingTerminalsStopTests.quitAppAsync(fixture, true);
      await host.waitForStopAsync();
      const listed = await LastingTerminalsStopTests.callAsync(terminals, HeldTerminalMethods.list, { module: "notes" });
      terminals.requestStop();
      await terminals.waitForStopAsync();

      Assert.areEqual(1, Array.isArray(listed) ? listed.length : -1);
    });
  }

  @TestMethod
  public keepsTheLastingPseudoTerminalsWhenItStopsWithoutAQuit(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const terminals = await LastingTerminalsStopTests.holdAsync(fixture);
      const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      await LastingTerminalsStopTests.askAsync(mainProcess, "main:0", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle, true).toJson());
      await host.waitForStopAsync();
      const listed = await LastingTerminalsStopTests.callAsync(terminals, HeldTerminalMethods.list, { module: "notes" });
      terminals.requestStop();
      await terminals.waitForStopAsync();

      Assert.areEqual(1, Array.isArray(listed) ? listed.length : -1);
    });
  }

  @TestMethod
  public keepsTheLastingPseudoTerminalsAtALaterStopOnceTheAppOpensAgainAfterAQuit(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const terminals = await LastingTerminalsStopTests.holdAsync(fixture);
      const { connection: cli } = await fixture.handshakeAsync("cli", RuntimeBuild.identity);
      const first = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      const kept = await LastingTerminalsStopTests.askAsync(first.connection, "main:0", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle, true, true).toJson());
      first.connection[Symbol.dispose]();
      await first.connection.waitForCloseAsync();
      const { connection: reopened } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      await LastingTerminalsStopTests.askAsync(reopened, "main:1", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle).toJson());
      cli[Symbol.dispose]();
      await host.waitForStopAsync();
      const listed = await LastingTerminalsStopTests.callAsync(terminals, HeldTerminalMethods.list, { module: "notes" });
      terminals.requestStop();
      await terminals.waitForStopAsync();

      Assert.isFalse(kept.hasFailed);
      Assert.areEqual(1, Array.isArray(listed) ? listed.length : -1);
    });
  }

  @TestMethod
  public endsTheLastingPseudoTerminalsAndTheTerminalHostWhenItStopsForAnUpdateWhateverTheSetting(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await using folder = await TemporaryFolderFixture.createAsync();
      const installation = UpdateBarrierFixture.open(folder.path);
      const host = await fixture.startAsync(30_000, undefined, undefined, process.env, new ServerSettings(undefined, undefined, undefined, undefined, 50, 1_000),
        installation.folder);
      const terminals = await LastingTerminalsStopTests.holdAsync(fixture);
      const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      await LastingTerminalsStopTests.askAsync(mainProcess, "main:0", ShellMethods.setSetting, new SettingValue(LastingTerminalsStopTests.KEEP, true).toJson());
      await UpdateBarrierFixture.holdAsync(installation);

      const prepared = await LastingTerminalsStopTests.askAsync(mainProcess, "main:1", ShellMethods.update, new UpdateRequest(installation.folder).toJson());
      const ready = UpdateReady.fromJson(prepared.payload);
      await LastingTerminalsStopTests.askAsync(mainProcess, "main:2", ShellMethods.stop, new StopRequest(StopPolicy.StopWork).toJson());
      await host.waitForStopAsync();
      await terminals.waitForStopAsync();
      const listed = await LastingTerminalsStopTests.callAsync(terminals, HeldTerminalMethods.list, { module: "notes" });

      Assert.areEqual(0, ready.problems.length);
      Assert.areEqual(JSON.stringify([process.pid]), JSON.stringify(ready.processes.filter(t => t.role === "terminal host").map(t => t.processId)));
      Assert.areEqual(0, Array.isArray(listed) ? listed.length : -1);
    });
  }

  private static async holdAsync(fixture: RuntimeHostFixture): Promise<TerminalHost> {
    const libraryUrl = await HeldTerminalLinkFixture.writeLibraryAsync(fixture.root);
    const terminals = await TerminalHost.startAsync(new TerminalHostOptions(fixture.dataDirectory, 60_000), process.platform, HeldTerminalLinkFixture.ANY_RUNTIME,
      new TextOutputFixture(), RuntimeBuild.identity, HeldTerminalEnderFixture.create());
    await LastingTerminalsStopTests.callAsync(terminals, HeldTerminalMethods.start,
      new HeldTerminalStart(new HeldTerminalName("notes", "shell-1"), libraryUrl, "/bin/sh", [], null, 80, 24, fixture.root, {}, false).toJson());
    return terminals;
  }

  private static async quitAsync(fixture: RuntimeHostFixture, keepsTerminals: boolean): Promise<void> {
    const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
    const { connection: cli } = await fixture.handshakeAsync("cli", RuntimeBuild.identity);
    const kept = await LastingTerminalsStopTests.askAsync(mainProcess, "main:0", ShellMethods.setSetting, new SettingValue(LastingTerminalsStopTests.KEEP, keepsTerminals).toJson());
    if (kept.hasFailed)
      throw new Error(`The setting was not written: ${kept.failure?.message}`);
    cli.sendMessages(new Request("cli:1", ShellMethods.quit, null));
    await UpdateBarrierFixture.readEventAsync(mainProcess, ShellEvents.quitting);
    await LastingTerminalsStopTests.askAsync(mainProcess, "main:1", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle, true, true).toJson());
    await RuntimeHostFixture.readAnswerAsync(cli);
  }

  private static async quitAppAsync(fixture: RuntimeHostFixture, keepsTerminals: boolean): Promise<void> {
    const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
    const kept = await LastingTerminalsStopTests.askAsync(mainProcess, "main:0", ShellMethods.setSetting, new SettingValue(LastingTerminalsStopTests.KEEP, keepsTerminals).toJson());
    if (kept.hasFailed)
      throw new Error(`The setting was not written: ${kept.failure?.message}`);
    await LastingTerminalsStopTests.askAsync(mainProcess, "main:1", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle, true, true).toJson());
  }

  private static async askAsync(connection: RawConnectionFixture, id: string, method: QualifiedName, payload: JsonValue): Promise<Response> {
    connection.sendMessages(new Request(id, method, payload));
    return RuntimeHostFixture.readAnswerAsync(connection);
  }

  private static async callAsync(host: TerminalHost, method: QualifiedName, payload: JsonValue): Promise<JsonValue> {
    const handler = host.methods.find(method);
    if (Object.isUndefined(handler))
      throw new Error(`${method.text} is not registered.`);
    return handler.handleAsync(new RequestContext("runtime", payload, new AbortController().signal, 1));
  }
}
