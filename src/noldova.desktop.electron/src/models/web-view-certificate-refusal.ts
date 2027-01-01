/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { WebViewCertificateProblem } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";

export class WebViewCertificateRefusal {
  public readonly site: string;
  public readonly host: string;
  public readonly error: string;
  public readonly fingerprint: string;
  public readonly isStrict: boolean;

  public constructor(site: string, host: string, error: string, fingerprint: string, isStrict: boolean = false) {
    this.site = site;
    this.host = host;
    this.error = error;
    this.fingerprint = fingerprint;
    this.isStrict = isStrict;
  }

  public static read(address: string, error: string, certificate: unknown): WebViewCertificateRefusal | null {
    const url = URL.parse(address);
    const fingerprint: unknown = Object.isObject(certificate) ? Reflect.get(certificate, Resources.fingerprintField) : null;
    return url?.protocol === Resources.secureScheme && Object.isString(fingerprint) && fingerprint.length > 0
      ? new WebViewCertificateRefusal(url.origin, url.hostname, error.replace(Resources.engineErrorPrefix, String.empty), fingerprint) : null;
  }

  public get problem(): WebViewCertificateProblem {
    return Resources.certificateProblems.get(this.error) ?? WebViewCertificateProblem.Other;
  }

  public get mayOpen(): boolean {
    return !this.isStrict && Resources.openableCertificateErrors.includes(this.error);
  }

  public asStrict(): WebViewCertificateRefusal {
    return new WebViewCertificateRefusal(this.site, this.host, this.error, this.fingerprint, true);
  }
}
