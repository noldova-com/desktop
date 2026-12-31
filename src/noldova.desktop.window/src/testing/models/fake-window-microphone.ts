/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Signal } from "@angular/core";

import { Fake } from "@noldova/desktop.protocol/testing";

import type { MicrophoneState } from "../../app/enums/microphone-state.js";
import type { IWindowMicrophone } from "../../app/interfaces/i-window-microphone.js";

export class FakeWindowMicrophone extends Fake<IWindowMicrophone> implements IWindowMicrophone {
  public readonly placeButton: IWindowMicrophone["placeButton"] = (...args) => this.track("placeButton", args);
  public readonly stop: IWindowMicrophone["stop"] = (...args) => this.tell("stop", args, this.answers.stop);

  public get state(): Signal<MicrophoneState> {
    return this.propertyOf("state", this.answers.state);
  }

  public get loudness(): Signal<number> {
    return this.propertyOf("loudness", this.answers.loudness);
  }
}
