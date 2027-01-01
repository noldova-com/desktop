/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { QualifiedName } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";

export class HeldTerminalMethods {
  public static readonly start: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.startMember);
  public static readonly list: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.listMember);
  public static readonly attach: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.attachMember);
  public static readonly detach: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.detachMember);
  public static readonly write: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.writeMember);
  public static readonly resize: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.resizeMember);
  public static readonly pause: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.pauseMember);
  public static readonly resume: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.resumeMember);
  public static readonly kill: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.killMember);
  public static readonly forget: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.forgetMember);
  public static readonly modules: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.modulesMember);
  public static readonly host: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.hostMember);
  public static readonly held: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.heldMember);
  public static readonly end: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.endMember);
  public static readonly output: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.outputMember);
  public static readonly exited: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.exitedMember);
  public static readonly detached: QualifiedName = new QualifiedName(Resources.heldTerminalsOwner, Resources.detachedMember);
}
