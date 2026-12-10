/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Request, ShellMethods, StopPolicy, StopRequest } from "@noldova/desktop.protocol";
import { RuntimeBuild } from "@noldova/desktop.runtime";

import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";

@TestClass
export class WorkMethodTests {
  @TestMethod
  public listsTheWorkInProgressWithoutStopping(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const { connection } = await fixture.handshakeAsync("cli", RuntimeBuild.identity);

      connection.sendMessages(new Request("cli:1", ShellMethods.work, null));
      const idle = await connection.readTextAsync();
      const work = host.work.begin("Indexing the project");
      const began = await connection.readTextAsync();
      connection.sendMessages(new Request("cli:2", ShellMethods.work, null));
      const busy = await connection.readTextAsync();
      work[Symbol.dispose]();
      const ended = await connection.readTextAsync();
      connection.sendMessages(new Request("cli:3", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle).toJson()));

      Assert.areEqual("{\"kind\":\"Response\",\"id\":\"cli:1\",\"payload\":{\"descriptions\":[],\"sequence\":0}}", idle);
      Assert.areEqual("{\"kind\":\"Event\",\"name\":\"desktop.work\",\"payload\":{\"descriptions\":[\"Indexing the project\"],\"sequence\":1}}", began);
      Assert.areEqual("{\"kind\":\"Response\",\"id\":\"cli:2\",\"payload\":{\"descriptions\":[\"Indexing the project\"],\"sequence\":1}}", busy);
      Assert.areEqual("{\"kind\":\"Event\",\"name\":\"desktop.work\",\"payload\":{\"descriptions\":[],\"sequence\":2}}", ended);
      Assert.isFalse(work.signal.aborted);
      Assert.areEqual("request", await host.waitForStopAsync());
    });
  }

  @TestMethod
  public listsAndPublishesTheAsksToStayAwakeApartFromTheWork(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const { connection } = await fixture.handshakeAsync("cli", RuntimeBuild.identity);

      connection.sendMessages(new Request("cli:1", ShellMethods.awake, null));
      const asleep = await connection.readTextAsync();
      const ask = host.awake.begin("Replying");
      const began = await connection.readTextAsync();
      connection.sendMessages(new Request("cli:2", ShellMethods.awake, null), new Request("cli:3", ShellMethods.work, null));
      const awake = await connection.readTextAsync();
      const work = await connection.readTextAsync();
      ask[Symbol.dispose]();
      const ended = await connection.readTextAsync();
      connection.sendMessages(new Request("cli:4", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle).toJson()));

      Assert.areEqual("{\"kind\":\"Response\",\"id\":\"cli:1\",\"payload\":{\"descriptions\":[],\"sequence\":0}}", asleep);
      Assert.areEqual("{\"kind\":\"Event\",\"name\":\"desktop.awake\",\"payload\":{\"descriptions\":[\"Replying\"],\"sequence\":1}}", began);
      Assert.areEqual("{\"kind\":\"Response\",\"id\":\"cli:2\",\"payload\":{\"descriptions\":[\"Replying\"],\"sequence\":1}}", awake);
      Assert.areEqual("{\"kind\":\"Response\",\"id\":\"cli:3\",\"payload\":{\"descriptions\":[],\"sequence\":0}}", work);
      Assert.areEqual("{\"kind\":\"Event\",\"name\":\"desktop.awake\",\"payload\":{\"descriptions\":[],\"sequence\":2}}", ended);
      Assert.areEqual("request", await host.waitForStopAsync());
    });
  }
}
