/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FakePublicKeyCredential {
  public static isConditionalMediationAvailable(): Promise<boolean> {
    return Promise.resolve(true);
  }

  public static getClientCapabilities(): Promise<object> {
    return Promise.resolve({ conditionalGet: true, hybridTransport: true, passkeyPlatformAuthenticator: true, relatedOrigins: true });
  }
}
