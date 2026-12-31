/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { MicrophoneEvent, MicrophoneEventKind } from "@noldova/desktop.protocol";

import { ModuleDeactivatedException } from "../../../src/exceptions/module-deactivated.exception.js";
import { ClientClosures } from "../../../src/services/endpoint/client-closures.js";
import { MicrophoneCenter } from "../../../src/services/microphone/microphone-center.js";
import { ModuleMicrophone } from "../../../src/services/microphone/module-microphone.js";
import { MicrophoneReceiverFixture } from "../../fixtures/microphone-receiver.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class ModuleMicrophoneTests {
  private readonly stopping: AbortController = new AbortController();
  private readonly registrations: Disposable[] = [];
  private readonly center: MicrophoneCenter = new MicrophoneCenter("recorder", new ClientClosures(new TextOutputFixture()), new TextOutputFixture());
  private readonly microphone: ModuleMicrophone = new ModuleMicrophone("recorder", this.center, this.registrations, this.stopping.signal);
  private readonly receiver: MicrophoneReceiverFixture = new MicrophoneReceiverFixture();

  @TestMethod
  public endsTheReceivingWithTheFunctionItReturns(): void {
    const stop = this.microphone.receive(this.receiver);

    const before = this.start();
    stop();
    const after = this.start();

    Assert.areEqual("true,false", [before, after].join(","));
  }

  @TestMethod
  public endsTheReceivingWithThePartsRegistrations(): void {
    this.microphone.receive(this.receiver);

    for (const registration of this.registrations)
      registration[Symbol.dispose]();

    Assert.areEqual(1, this.registrations.length);
    Assert.isFalse(this.start());
  }

  @TestMethod
  public refusesADeactivatedPartAndOneTheAppDoesNotName(): void {
    const other = new ModuleMicrophone("notes", this.center, this.registrations, this.stopping.signal);

    Assert.throws(() => other.receive(this.receiver), ArgumentException);
    this.stopping.abort();
    Assert.throws(() => this.microphone.receive(this.receiver), ModuleDeactivatedException);

    Assert.areEqual(0, this.registrations.length);
  }

  private start(): boolean {
    return this.center.hear(1, new MicrophoneEvent(MicrophoneEventKind.Started, 1, 3));
  }
}
