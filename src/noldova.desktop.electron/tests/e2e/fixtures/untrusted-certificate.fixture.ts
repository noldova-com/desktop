/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { CertificateNotMadeException } from "../exceptions/certificate-not-made.exception.ts";

export class UntrustedCertificateFixture {
  private static readonly TIMEOUT: number = 30_000;

  public readonly key: string;
  public readonly certificate: string;

  private constructor(key: string, certificate: string) {
    this.key = key;
    this.certificate = certificate;
  }

  public static async createAsync(): Promise<UntrustedCertificateFixture> {
    const folder = await mkdtemp(join(tmpdir(), "desktop-certificate-"));
    try {
      const [key, certificate] = [join(folder, "key.pem"), join(folder, "certificate.pem")];
      await promisify(execFile)("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", certificate, "-days", "1", "-subj", "/CN=localhost"],
        { windowsHide: true, timeout: UntrustedCertificateFixture.TIMEOUT });
      return new UntrustedCertificateFixture(await readFile(key, "utf8"), await readFile(certificate, "utf8"));
    }
    catch (error) {
      throw new CertificateNotMadeException(String(error));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
