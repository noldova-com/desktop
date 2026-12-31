/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { MicrophoneEvent, MicrophoneEventKind } from "@noldova/desktop.protocol";

import { ClientClosure } from "../../../src/models/client-closure.js";
import { EventChannel } from "../../../src/models/event-channel.js";
import { ClientClosures } from "../../../src/services/endpoint/client-closures.js";
import { MicrophoneCenter } from "../../../src/services/microphone/microphone-center.js";
import { MicrophoneReceiverFixture } from "../../fixtures/microphone-receiver.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class MicrophoneCenterTests {
  private static readonly SOUND: string = Buffer.from(Int8Array.from([1, 0, -2, -1])).toString("base64");

  private readonly output: TextOutputFixture = new TextOutputFixture();
  private readonly lost: string[] = [];
  private readonly closures: ClientClosures = new ClientClosures(this.output);
  private readonly center: MicrophoneCenter = new MicrophoneCenter("recorder", this.closures, this.output,
    new EventChannel((payload, connection, window) => this.lost.push(`${connection} ${window} ${JSON.stringify(payload)}`), () => undefined));
  private readonly receiver: MicrophoneReceiverFixture = new MicrophoneReceiverFixture();

  @TestMethod
  public givesTheNamedModuleWhatTheMicrophoneHeardInOrder(): void {
    this.center.receive("recorder", this.receiver);

    const taken = [this.start(1), this.hear(1), this.hear(1), this.end(1)];

    Assert.areEqual("true,true,true,true", taken.join(","));
    Assert.areEqual("started 3|1,-2|1,-2|ended", this.receiver.heard.join("|"));
  }

  @TestMethod
  public refusesEveryOtherModuleAndASecondReceiver(): void {
    this.center.receive("recorder", this.receiver);

    const other = Assert.throws(() => this.center.receive("notes", new MicrophoneReceiverFixture()), ArgumentException);
    const second = Assert.throws(() => this.center.receive("recorder", new MicrophoneReceiverFixture()), ArgumentException);
    const unnamed = new MicrophoneCenter(null, this.closures, this.output);

    Assert.areEqual("The app's package.json doesn't name notes in desktop.product.microphoneModule, so it receives no sound from the microphone. (Parameter 'receiver')", other.message);
    Assert.areEqual("recorder already receives the sound from the microphone; end that first. (Parameter 'receiver')", second.message);
    Assert.throws(() => unnamed.receive("recorder", this.receiver), ArgumentException);
  }

  @TestMethod
  public takesNothingWithoutAReceiverOrOutsideTheCurrentStart(): void {
    const early = this.start(1);
    this.center.receive("recorder", this.receiver);

    const taken = [this.hear(1), this.end(1), this.start(2), this.hear(1), this.end(1), this.hear(2, 8), this.end(2, 8), this.end(2), this.end(2), this.hear(2)];

    Assert.isFalse(early);
    Assert.areEqual("false,false,true,false,false,false,false,true,false,false", taken.join(","));
    Assert.areEqual("started 3|ended", this.receiver.heard.join("|"));
  }

  @TestMethod
  public endsTheEarlierStartBeforeTheNext(): void {
    this.center.receive("recorder", this.receiver);

    this.start(1);
    this.start(2);

    Assert.areEqual("started 3|ended|started 3", this.receiver.heard.join("|"));
  }

  @TestMethod
  public endsWhenTheMainProcessItselfGoesAndNotWithAWindowOrAnotherClient(): void {
    this.center.receive("recorder", this.receiver);
    this.start(1);

    this.closures.report(new ClientClosure(7, 3));
    this.closures.report(new ClientClosure(8, null));
    const before = this.receiver.heard.join("|");
    this.closures.report(new ClientClosure(7, null));
    this.closures.report(new ClientClosure(7, null));

    Assert.areEqual("started 3", before);
    Assert.areEqual("started 3|ended", this.receiver.heard.join("|"));
    Assert.isFalse(this.hear(1));
  }

  @TestMethod
  public givesNothingMoreOnceTheReceivingEndsAndTakesTheNextReceiver(): void {
    const receiving = this.center.receive("recorder", this.receiver);
    const next = new MicrophoneReceiverFixture();
    this.start(1);

    receiving[Symbol.dispose]();
    const refused = this.hear(1);
    this.center.receive("recorder", next);
    receiving[Symbol.dispose]();
    const late = this.hear(1);
    const taken = this.start(2);

    Assert.areEqual("false,false,true", [refused, late, taken].join(","));
    Assert.areEqual("started 3", this.receiver.heard.join("|"));
    Assert.areEqual("started 3", next.heard.join("|"));
  }

  @TestMethod
  public tellsTheMainProcessAtOnceThatAStartLostItsReceiverAndNothingWithoutAStart(): void {
    const idle = this.center.receive("recorder", this.receiver);
    idle[Symbol.dispose]();
    const receiving = this.center.receive("recorder", this.receiver);
    this.start(4);
    const before = this.lost.length;

    receiving[Symbol.dispose]();
    receiving[Symbol.dispose]();

    Assert.areEqual(0, before);
    Assert.areEqual("7 null {\"attempt\":4}", this.lost.join("|"));
    Assert.areEqual("started 3", this.receiver.heard.join("|"));
  }

  @TestMethod
  @TestData("started")
  @TestData("sound")
  public refusesAStartWhoseReceiverLeavesInsideItsOwnCallback(kind: string): void {
    const receiving = this.center.receive("recorder", this.receiver);
    this.receiver.acts.set(kind, () => receiving[Symbol.dispose]());

    const taken = [this.start(1), this.hear(1)];

    Assert.areEqual(kind === "started" ? "false,false" : "true,false", taken.join(","));
    Assert.areEqual("7 null {\"attempt\":1}", this.lost.join("|"));
  }

  @TestMethod
  public givesTheNextStartToTheReceiverThatCameWhileTheEarlierOneEnded(): void {
    const receiving = this.center.receive("recorder", this.receiver);
    const next = new MicrophoneReceiverFixture();
    this.receiver.acts.set("ended", () => {
      receiving[Symbol.dispose]();
      this.center.receive("recorder", next);
    });
    this.start(1);

    const taken = [this.start(2), this.hear(2), this.end(2)];

    Assert.areEqual("true,true,true", taken.join(","));
    Assert.areEqual("started 3|ended", this.receiver.heard.join("|"));
    Assert.areEqual("started 3|1,-2|ended", next.heard.join("|"));
  }

  @TestMethod
  public keepsASecondReceivingOfTheSameReceiverWhenTheFirstIsEndedAgain(): void {
    const first = this.center.receive("recorder", this.receiver);
    first[Symbol.dispose]();
    this.center.receive("recorder", this.receiver);
    this.start(1);

    first[Symbol.dispose]();
    const taken = [this.hear(1), this.end(1)];

    Assert.areEqual("true,true", taken.join(","));
    Assert.areEqual("started 3|1,-2|ended", this.receiver.heard.join("|"));
    Assert.areEqual(0, this.lost.length);
  }

  @TestMethod
  @TestData("started")
  @TestData("sound")
  @TestData("ended")
  public endsAStartWhoseReceiverFailsAndSaysSo(kind: string): void {
    this.center.receive("recorder", this.receiver);
    this.receiver.failsOn = kind;

    const taken = [this.start(1), this.hear(1), this.end(1)];
    this.receiver.failsOn = null;
    const again = this.start(2);

    Assert.areEqual(1, taken.filter((t, i) => !t && taken.slice(0, i).every(u => u)).length);
    Assert.areEqual(kind === "ended" ? 1 : 0, this.receiver.heard.filter(t => t === "ended").length);
    Assert.isTrue(again);
    Assert.isTrue(this.output.text.startsWith("The part that receives the sound from the microphone failed, so it ended: "), this.output.text);
  }

  private start(attempt: number): boolean {
    return this.center.hear(7, new MicrophoneEvent(MicrophoneEventKind.Started, attempt, 3));
  }

  private hear(attempt: number, connection: number = 7): boolean {
    return this.center.hear(connection, new MicrophoneEvent(MicrophoneEventKind.Heard, attempt, 3, MicrophoneCenterTests.SOUND));
  }

  private end(attempt: number, connection: number = 7): boolean {
    return this.center.hear(connection, new MicrophoneEvent(MicrophoneEventKind.Ended, attempt, 3));
  }
}
