/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IMicrophoneReceiver, IRuntimeMicrophone } from "@noldova/desktop.runtime";
import { FakeRuntimeMicrophone } from "@noldova/desktop.runtime/testing";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { type FakeMember, FakeMembersFixture } from "../../fixtures/fake-members.fixture.js";

@TestClass
export class FakeRuntimeMicrophoneTests {
  private static readonly MEMBERS: Readonly<Record<keyof IRuntimeMicrophone, FakeMember<IRuntimeMicrophone>>> = {
    receive: ["registered", t => t.receive(FakeRuntimeMicrophoneTests.writeTo([]))]
  };

  @TestMethod
  public async standsInForEveryMemberOfTheInterface(): Promise<void> {
    Assert.areEqual(FakeMembersFixture.expected(FakeRuntimeMicrophoneTests.MEMBERS),
      await FakeMembersFixture.observeAsync<IRuntimeMicrophone>(() => new FakeRuntimeMicrophone(), FakeRuntimeMicrophoneTests.MEMBERS));
  }

  @TestMethod
  public tellsTheReceiverUntilItsReceivingEnds(): void {
    const microphone = new FakeRuntimeMicrophone();
    const heard: string[] = [];
    const stop = microphone.receive(FakeRuntimeMicrophoneTests.writeTo(heard));

    microphone.raiseStarted(3);
    microphone.raiseSound(new Int16Array([1, -2]));
    microphone.raiseEnded();
    stop();
    microphone.raiseStarted(4);
    microphone.raiseSound(new Int16Array([5]));
    microphone.raiseEnded();

    Assert.areEqual("started 3|1,-2|ended", heard.join("|"));
  }

  private static writeTo(heard: string[]): IMicrophoneReceiver {
    return {
      onStarted: t => heard.push(`started ${t}`),
      onSound: t => heard.push(t.join(",")),
      onEnded: () => heard.push("ended")
    };
  }
}
