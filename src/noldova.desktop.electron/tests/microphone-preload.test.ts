/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { Resources } from "../src/resources.js";
import { MicrophonePreloadFixture } from "./fixtures/microphone-preload.fixture.js";

@TestClass
export class MicrophonePreloadTests {
  @TestMethod
  public async opensTheMicrophoneAloneAndSendsWholePiecesOfItsSound(): Promise<void> {
    const preload = new MicrophonePreloadFixture();

    await preload.loadAsync(Array<number>(800).fill(0.5), Array<number>(800).fill(-0.5), Array<number>(1700).fill(2), Array<number>(10).fill(0));

    Assert.areEqual("[{\"audio\":{\"channelCount\":1,\"echoCancellation\":true,\"noiseSuppression\":true,\"autoGainControl\":true}}]", JSON.stringify(preload.asked));
    Assert.areEqual("{\"sampleRate\":16000,\"sinkId\":{\"type\":\"none\"}}", JSON.stringify(preload.audio[0]));
    Assert.areEqual("1600:16384,-16383|1700:32767", preload.samples());
    Assert.areEqual([Resources.microphoneOpenedChannel, Resources.microphoneSoundChannel, Resources.microphoneSoundChannel, Resources.microphoneFailedChannel].join(","),
      preload.sent.map(([channel]) => channel).join(","));
    Assert.areEqual("The microphone ended by itself.", preload.sent.at(-1)?.[1]);
    Assert.areEqual(4, preload.closed);
  }

  @TestMethod
  @TestData("about:blank")
  @TestData("chrome-error://chromewebdata/")
  public async staysSilentOnEveryPageButItsOwn(address: string): Promise<void> {
    const preload = new MicrophonePreloadFixture();
    preload.address = address;

    await preload.loadAsync([0.1]);

    Assert.areEqual(0, preload.asked.length);
    Assert.areEqual(0, preload.sent.length);
  }

  @TestMethod
  public async saysWhyItCouldNotOpen(): Promise<void> {
    const missing = new MicrophonePreloadFixture();
    missing.refusal = new DOMException("Requested device not found", "NotFoundError");
    const odd = new MicrophonePreloadFixture();
    odd.refusal = "broken";

    await missing.loadAsync();
    await odd.loadAsync();

    Assert.areEqual(JSON.stringify([[Resources.microphoneFailedChannel, "NotFoundError: Requested device not found"]]), JSON.stringify(missing.sent));
    Assert.areEqual(JSON.stringify([[Resources.microphoneFailedChannel, "broken"]]), JSON.stringify(odd.sent));
  }

  @TestMethod
  public async saysSoWhenTheDeviceGoesAway(): Promise<void> {
    const preload = new MicrophonePreloadFixture();
    await preload.loadAsync([0.1]);
    const before = preload.sent.length;

    for (const end of preload.ended)
      end();

    Assert.areEqual(1, preload.ended.length);
    Assert.areEqual(before + 1, preload.sent.length);
    Assert.areEqual(Resources.microphoneFailedChannel, preload.sent.at(-1)?.[0]);
  }
}
