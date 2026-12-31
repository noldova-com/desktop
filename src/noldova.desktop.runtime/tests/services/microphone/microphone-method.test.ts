/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FailureCode, MicrophoneEvent, MicrophoneEventKind, QualifiedName, Request, ShellMethods } from "@noldova/desktop.protocol";
import { RuntimeBuild } from "@noldova/desktop.runtime";

import { MethodFailureException } from "../../../src/exceptions/method-failure.exception.js";
import { RequestContext } from "../../../src/models/request-context.js";
import { ClientClosures } from "../../../src/services/endpoint/client-closures.js";
import { MicrophoneCenter } from "../../../src/services/microphone/microphone-center.js";
import { MicrophoneMethod } from "../../../src/services/microphone/microphone-method.js";
import { MicrophoneReceiverFixture } from "../../fixtures/microphone-receiver.fixture.js";
import { ModuleSourceFixture } from "../../fixtures/module-source.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class MicrophoneMethodTests {
  private static readonly STARTED: MicrophoneEvent = new MicrophoneEvent(MicrophoneEventKind.Started, 1, 3);
  private static readonly PART: string = [
    "export class RuntimePart {",
    "  async activateAsync(context) {",
    "    const heard = [];",
    "    context.microphone.receive({",
    "      onStarted: t => heard.push(`started ${t}`),",
    "      onSound: t => heard.push([...t].join()),",
    "      onEnded: () => heard.push(\"ended\")",
    "    });",
    "    context.registerMethod(`${context.moduleId}.echo`, { handleAsync: async () => heard });",
    "  }",
    String.empty,
    "  async deactivateAsync() {",
    "  }",
    "}",
    String.empty
  ].join("\n");

  @TestMethod
  public async takesTheMicrophoneFromTheMainProcessItselfOnly(): Promise<void> {
    const receiver = new MicrophoneReceiverFixture();
    const center = new MicrophoneCenter("recorder", new ClientClosures(new TextOutputFixture()), new TextOutputFixture());
    center.receive("recorder", receiver);
    const method = new MicrophoneMethod(center);
    const { signal } = new AbortController();
    const payload = MicrophoneMethodTests.STARTED.toJson();

    for (const context of [new RequestContext("cli", payload, signal, 2), new RequestContext("main", payload, signal, 1, 3)]) {
      const exception = await Assert.throwsAsync(() => method.handleAsync(context), MethodFailureException);
      Assert.areEqual(`${FailureCode.Unauthorized}: Only the main process passes sound from the microphone.`, `${exception.failure.code}: ${exception.failure.message}`);
    }
    Assert.throws(() => method.handleAsync(new RequestContext("main", { kind: "Started" }, signal, 1)), JsonException);
    const before = receiver.heard.length;
    const answer = await method.handleAsync(new RequestContext("main", payload, signal, 1));

    Assert.areEqual(0, before);
    Assert.areEqual(true, answer);
    Assert.areEqual("started 3", receiver.heard.join("|"));
  }

  @TestMethod
  public async passesTheSoundToThePartTheAppNamesAndEndsItWithTheMainProcess(): Promise<void> {
    await using fixture = await RuntimeHostFixture.createAsync(null, "recorder");
    await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("recorder", MicrophoneMethodTests.PART)]));
    const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
    const { connection: cli } = await fixture.handshakeAsync("cli", RuntimeBuild.identity);
    const sound = new MicrophoneEvent(MicrophoneEventKind.Heard, 1, 3, Buffer.from(Int8Array.from([1, 0, -2, -1])).toString("base64"));

    mainProcess.sendMessages(new Request("main:1", ShellMethods.microphone, MicrophoneMethodTests.STARTED.toJson()), new Request("main:2", ShellMethods.microphone, sound.toJson()));
    const taken = await RuntimeHostFixture.readResponsesAsync(mainProcess, 2);
    const read = await RuntimeHostFixture.callAsync(cli, "cli:1", new QualifiedName("recorder", "echo"), null);

    Assert.areEqual("true,true", ["main:1", "main:2"].map(t => taken.get(t)?.payload).join(","));
    Assert.areEqual("[\"started 3\",\"1,-2\"]", JSON.stringify(read?.payload));
  }

  @TestMethod
  public async refusesTheSoundToAPartTheAppDoesNotName(): Promise<void> {
    await using fixture = await RuntimeHostFixture.createAsync();
    await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("recorder", MicrophoneMethodTests.PART)]));
    const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

    const answer = await RuntimeHostFixture.callAsync(mainProcess, "main:1", ShellMethods.microphone, MicrophoneMethodTests.STARTED.toJson());

    Assert.areEqual(false, answer?.payload);
  }
}
