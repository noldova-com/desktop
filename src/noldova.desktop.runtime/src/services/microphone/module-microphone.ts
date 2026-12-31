/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IMicrophoneReceiver } from "../../interfaces/i-microphone-receiver.js";
import type { IRuntimeMicrophone } from "../../interfaces/i-runtime-microphone.js";
import { ModuleDeactivatedException } from "../../exceptions/module-deactivated.exception.js";
import type { MicrophoneCenter } from "./microphone-center.js";

export class ModuleMicrophone implements IRuntimeMicrophone {
  private readonly moduleId: string;
  private readonly center: MicrophoneCenter;
  private readonly registrations: Disposable[];
  private readonly stopping: AbortSignal;

  public constructor(moduleId: string, center: MicrophoneCenter, registrations: Disposable[], stopping: AbortSignal) {
    this.moduleId = moduleId;
    this.center = center;
    this.registrations = registrations;
    this.stopping = stopping;
  }

  public receive(receiver: IMicrophoneReceiver): () => void {
    if (this.stopping.aborted)
      throw new ModuleDeactivatedException(this.moduleId);
    const registration = this.center.receive(this.moduleId, receiver);
    this.registrations.push(registration);
    return () => registration[Symbol.dispose]();
  }
}
