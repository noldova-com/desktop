# Permissions

**Scope:** The permission contract: how a tool call asks the person before an agent acts, who answers, how remembered answers are kept and revoked, and what fails closed; and what the file grants that give a module a file the person picked, dropped or pasted do and don't guard, and how a web page gets a file.
The calls that raise requests are in [TOOLS.md](TOOLS.md).

## Roles

- A **request** asks whether one call of a tool may take one action on one subject.
- The module that handles the call raises the request and waits for the decision; it decides when to ask, from its own rules and the action's risk.
- The **answerer** decides: the person, through a card the window shows, or a policy the app sets.
- Noldova Desktop carries the request, keeps remembered answers, and applies the expiry and the fail-closed rules; it never decides an action itself.

## Raising a request

- A handler raises a request through its call, `call.requestPermissionAsync(request, signal?)`, so the session and the scope come from the call and can't be named by the module or the agent.
- A request holds:

| Field | Holds |
|---|---|
| `action` | The action's name, `<id>.<name>` in camelCase, such as `notes.deleteItem`; the module lists its actions in its document. |
| `subject` | Optional: an opaque string, at most 1,024 characters, naming what the action is on, such as an item or an origin; remembered answers match it exactly, and a module refuses an action whose subject would be longer. |
| `title` | One line that tells the person what the agent wants to do, with no control or bidirectional control characters: none of Unicode's `Cc` or `Bidi_Control`, and no line or paragraph separator. |
| `details` | Labeled items, each `text`, `code`, `secret` or `agentText`; the window shows a `secret` item hidden, and an `agentText` item as words the agent wrote. Each item's label is one line with no control or bidirectional control characters, as the title's. An item may set `isBare` to `true`: a permissions module then shows its value without its label, as a commit message or a diff reads on its own, and the label still names the item to assistive technology. Absent means `false`; any other value refuses the request. |
| `risk` | `low`, `medium` or `high`, within the tool's `risk.maximum`. |
| `isAsking` | Optional: `false` when the module would let the app's policy answer without asking the person; `true` when absent. |
| `requiresPerson` | When true, only the person may answer. The request cannot set `isAsking` to false or `isRememberedOnly` to true, or offer `AllowAlways` or `DenyAlways`. Omission or false keeps the usual policy. |
| `options` | The answers the person may give, a non-empty subset of `AllowOnce`, `AllowAlways`, `Deny`, `DenyAlways` and `TakeOver`; a `high` request that gives `labels` with at least one entry or offers `TakeOver` offers neither `AllowAlways` nor `DenyAlways`, and a remembered `allowedAlways` never decides it, while a remembered `deniedAlways` still does for ordinary requests. |
| `labels` | Optional: the module's own words for an offered `AllowOnce`, `AllowAlways` or `TakeOver`, such as "Allow for this chat", "Allow this site for the project" or "I'll type it myself"; `TakeOver` must have one, the answerer gets them exactly as given, and an empty `labels` counts as none. |
| `isRememberedOnly` | Optional: when `true`, only a remembered answer decides, and without one the request is `denied` without asking anyone. |
| `isSessionOwned` | Optional: `true` when the request's resource is one the session opened itself, not one shared with it, and the place where that resource acts when the request is raised, such as a terminal's current folder at that moment, lies inside the folder the app bound to the session through the binding the module's document names; a module that can't tell either leaves the flag out. The flag says only where the resource is, never what the action may read or change: a command run from inside that folder can still reach anything outside it, so an answerer must not take the flag as the action staying inside the folder. It never lowers the risk or changes the options, and the app's own card and policy don't use it. Absent means `false`. |

- A call of a tool whose `hints.isReadOnly` is `true` and whose `risk.maximum` is `low` raises no request: the grant the person gave the app's agents covers it.
- A call may raise several requests, one at a time, and each counts on its own.
- Aborting the call's signal withdraws its waiting request and removes its card.
- A module withdraws one request, without ending its call, by aborting the `signal` it raised the request with, such as when the page the request is about has closed: the card goes away, the decision is `withdrawn`, and nothing is kept.
  It works also after the call has returned.
- A request for an action whose exact input the module can't show in its details is refused before it is raised: the module fails the call as `Refused`.

## The decision

- Each request gets an `id`, unique in the runtime, which its question and its decision carry.
- The request resolves with one decision, and `isRemembered` when a remembered answer gave it:

| Decision | Means |
|---|---|
| `allowedOnce` | This call may act. |
| `allowedAlways` | This call may act, and the answer is kept for later calls. |
| `denied` | This call may not act. |
| `deniedAlways` | This call may not act, and the answer is kept for later calls. |
| `expired` | Nobody answered in time. |
| `withdrawn` | Before an answer, the module withdrew the request, or the call was aborted, for any of the reasons in [TOOLS.md](TOOLS.md#how-an-aborted-call-ends). |
| `takenOver` | This call may not act, and the person takes the action over; nothing is kept. |

- On `takenOver` the module hands the action to the person, such as by focusing the field they will type into, and fails the call as `Denied`.
- The module fails the call on `denied` and `deniedAlways` as `Denied`, on `expired` as `Expired`, and on `withdrawn` as `Withdrawn`, except after the point of no return of a tool that isn't resumable, where each is `OutcomeUncertain`, as [TOOLS.md](TOOLS.md#how-an-aborted-call-ends) says.
- If what the person allowed changed before the module acts, such as the subject moving, the module doesn't act and fails the call as `Stale`.
- The module never acts before the decision, and never acts on any decision other than the two that allow.

## A call's requests

- The result or failure a call returns lists the requests the call raised, as `requests`, in the order they were raised, whatever the module gave; it is empty when the call raised none, and leaves out a request still waiting when the call returns.
- Each entry has the request's `id`, its `risk`, the `decision`, and `isRemembered`; a request whose risk can't be read or isn't a risk counts as `High`.
- The list covers what the answerer never sees: a remembered answer, a request refused as malformed or while another waits, and one withdrawn before it was asked.
- So an agent app can tell a call that ran without asking from one the person allowed, and tie each request to the approval it showed by the `id`, even for parallel calls in one session.

## Answering

- The app names its permissions module, one of its modules, in `desktop.product.permissionsModule`, as [BUILD.md](BUILD.md#an-apps-inputs) says, and the build refuses a name that isn't one of `desktop.modules`.
- The app's permissions module registers one answerer, `context.permissions.registerAnswerer(answerer)`, which receives each request with its id, module, session and scope and returns the decision; a second registration is refused, and so is one from any other module; one made after the module's context is disposed registers nothing, so the next activation registers its answerer again.
- The answerer's signal aborts when the question ends so it can remove the card.
  A later answer has no effect.
  `signal.reason` carries only the `PermissionDecision` that ended the wait.
  Expiry gives `Expired`, withdrawal gives `Withdrawn`, and removing the answerer gives `Denied`.
  Neither the request content nor the caller's abort reason is forwarded.
  Answerers can ignore the reason.
  Older runtimes give a generic `AbortError`.
  If the reason is not a recognized `PermissionDecision`, the answerer knows only that the wait ended.
- Disposing the answerer's registration denies the requests waiting for it, and the requesting module's log says why.
- Without one, the request is `denied`, and the requesting module's log says why; Noldova Desktop's own card is still to come, as [Open points](#open-points) says.
- For ordinary requests the answerer gets the request only when no remembered answer decides it.

### When only the person may answer

Before raising a request with `requiresPerson`, check that `context.permissions.supportsPersonOnly` is true.
If the property is absent or false, refuse the action because older runtimes can discard the flag.
The runtime checks support again for each request and skips both reads and writes of remembered answers, including remembered denials.
An answerer opts in by setting `supportsPersonOnly` to true at registration.
It must show the person the card even when policy would allow the action automatically, and deny the request when it cannot show the card or obtain the person's decision.
Use the exact `PermissionOption` key for each label.
For example, offer `PermissionOption.AllowOnce` and set `labels: { [PermissionOption.AllowOnce]: "Allow for this share" }`.
Choosing that option returns `PermissionDecision.AllowedOnce` for this request.
The requesting module owns any grant for that share.
A late approval after the call ends or the registration changes cannot authorize the action.

### Showing details

- An answerer that shows a request to the person shows a detail's value so that no invisible character in it acts unseen, and a command or a commit message can't read differently from what it does.
  Every control character shows, C0 (U+0000 to U+001F), DEL (U+007F) and C1 (U+0080 to U+009F): the answerer may keep a line break as a line break where the value is text that spans lines, may show the line break, the tab and the carriage return as the named escapes `\n`, `\t` and `\r`, and shows every other control as its code point, such as `\u{0007}`.
  Two examples follow the rule in different ways: TeamRun's card keeps U+000A as a line break, turns CRLF into one line break and shows a tab or a lone carriage return as `\t` or `\r`; the Terminal module, which escapes text before it puts it in a request, refuses a command that holds a control character, so none reaches a request, shows a key sequence with `\t`, `\r` and `\n`, and shows a terminal's title or folder with its line break as `\u{000A}`.
  The answerer also shows as its code point, such as `\u{202E}`, every default-ignorable code point (`\p{Default_Ignorable_Code_Point}`) and format character (`\p{Cf}`), the bidirectional marks, embeddings, overrides and isolates among them, the Hangul fillers U+115F, U+1160, U+3164 and U+FFA0, the line and paragraph separators, and a lone surrogate.
  A variation selector, U+FE00 to U+FE0F or U+E0100 to U+E01EF, shows as its code point too, except U+FE0E or U+FE0F right after an emoji (`\p{Emoji}`), such as a keycap's `1` U+FE0F U+20E3, and any of them right after an ideograph (`\p{Ideographic}`).
  Noldova Desktop doesn't refuse a value for holding them, since right-to-left prose and emoji use them, though a module may refuse its own, as the Terminal module refuses a command with a control character; a detail's label and the title refuse control and bidirectional control characters instead, as [Raising a request](#raising-a-request) says.

## Remembered answers

- `allowedAlways` and `deniedAlways` are kept in Noldova Desktop's database, by module, action, subject and scope.
- An ordinary request matches a remembered answer with the same four exactly; a request without a subject matches only an answer without one.
- A remembered `allowedAlways` doesn't decide an ordinary `high` request that gives `labels` or offers `TakeOver`: the answerer is asked, so a remembered allow for a lower-risk action never stands in for one the person must take over; a remembered `deniedAlways` still decides it.
- A remembered answer outlives the session and the runtime, and lasts until it is revoked.
- `context.permissions.listRemembered()` lists the remembered answers, and `context.permissions.revoke(id)` removes one; only the app's permissions module and Noldova Desktop's own settings reach them, and Noldova Desktop's settings show them so the person can revoke each one.
- An `allowedAlways` counts once it is on the disk: the call waits for that, at most 30 seconds, and one that can't be saved, or not in that time, holds for its call only, as `allowedOnce`, and the module's log says why.
  When a slow save succeeds later, the answer is remembered from then on.
  The same question asked while the answer is being saved waits for it, for as long, and then follows the remembered answer or goes to the answerer; one that only the person may answer, or a `high` one that an `allowedAlways` never decides, doesn't wait.
- A `deniedAlways` and a revocation count at once, before they are on the disk.
  One that can't be saved still counts while the runtime runs, and is owed: the runtime tries it again every 5 seconds, when another permission was saved and as it stops.
  Until it is saved, a restart could bring back the older answer, so the runtime posts `desktop.permissionNotSaved`, one error for all that are owed, and logs why.
  It names each by its module, action and subject, three at most and then how many more, follows what is saved meanwhile, and is dismissed once all are.
  `context.permissions.savedAsync()` tells the app's permissions module whether all are saved; it rejects while one can't be.
- `listRemembered()` lists only the answers that are on the disk.
- Revoking an answer affects the next request, and a call that already has its decision keeps it.
- Any other module learns of a remembered answer only through a decision's `isRemembered`, and the app through a call's `requests`.

## Events

- `revoked(action, subject, scope)` reaches the runtime part of the module whose remembered answer was revoked, through `context.permissions.onRevoked(listener)`, so it can bring what it shows up to date; the next request already follows the revocation without it.
- A session's end or stop withdraws its waiting requests, also one whose call has already returned, as [TOOLS.md](TOOLS.md#events) says.

## Limits

| What | Limit |
|---|---|
| A request's wait | 5 minutes, then `expired`; the call's deadline doesn't run while it waits, as [TOOLS.md](TOOLS.md#calls) says. |
| A save's wait | 30 seconds for an `allowedAlways` to reach the disk, then the call goes on as `allowedOnce`. |
| A request's details | At most 80 KiB as JSON, as [TOOLS.md](TOOLS.md#limits) measures it, so any arguments the registry accepts fit with their labels, and at most 64 items. |
| A request's title | At most 200 characters. |
| A request's label | One line that isn't blank, at most 40 characters, with no control or bidirectional control characters, for an offered `AllowOnce`, `AllowAlways` or `TakeOver` only. |
| A call's waiting requests | One at a time; another one is `denied`. |
| A call's requests in all | At most 1,000: a later one is `denied`, the log says why, and the result doesn't list it in its `requests`, so a failure that carries them stays within [TOOLS.md](TOOLS.md#limits)'s 2 MiB. Each one stops the deadline for up to its wait, and the call keeps its resource's turn meanwhile, so how many a call raises below that is the module's to limit. |

## What fails closed

- A request that is invalid, over a limit, or names an option the call can't take is `denied`, and the log says why; so is a `high` request that gives `labels` or offers `TakeOver` and also offers `AllowAlways` or `DenyAlways`, while one without them is checked as before.
- An answerer that throws, returns something unknown or doesn't answer within the wait gives `denied` or `expired`, never an allow.
- A request raised after its call ended, or outside a call, is refused.
- A remembered answer that can't be read, or doesn't match exactly, doesn't decide; the request goes to the answerer.
- When the app has no answerer, a request that no remembered answer decides is `denied`, and the log says why; the wait for a closed window comes with Noldova Desktop's own card, as [Open points](#open-points) says.
- Stopping all agent control withdraws every waiting request; Noldova Desktop withdraws them all at once through `PermissionCenter.withdrawAll()`.
- A remembered answer never makes a module act on what it refuses even with permission.

## What stays product-neutral

- The module owns its actions, their risk, a request's details, the options it offers and their labels.
  A module that puts text it doesn't write, such as a person's, an agent's or a page's, in a title, a label or a detail's label removes or replaces control and bidirectional control characters first, or the request is `denied`.
- The app owns the answerer and its policy for ordinary requests.
  Only the person can approve a request with `requiresPerson`.
- Noldova Desktop names no action, subject or app, and treats subjects and scopes as opaque strings.

## File grants

A module's runtime part reads a file the person gives its window only through a one-use grant for its module, connection, window and page, as [RUNTIME.md](RUNTIME.md#file-grants) says; the window part never learns the file's path.
A runtime part shares one of its own files with its window's page only through a grant for its connection, window and page, which the main process serves on its own scheme, as [RUNTIME.md](RUNTIME.md#file-grants) and [WINDOW.md](WINDOW.md#the-main-process) say.
The window's page loads from the main process's `desktop-window` scheme, so its origin, `desktop-window://app`, is its own: a `file://` page, a `data:` page or a sandboxed frame has an opaque origin and can't pass for it, and none of them, nor a web view, can fetch the window app's files, as [WINDOW.md](WINDOW.md#the-main-process) says.
The page loads a share as an image or reads it with `fetch`: the scheme supports the Fetch API and is registered as CORS-enabled, which the page's `fetch` of another origin's address needs.
Electron applies no CORS check to a scheme served with `protocol.handle`: it answers any page in the session that serves the scheme, whatever `Access-Control-Allow-Origin` says, and the handler gets no `Origin` header, so neither the header nor the handler can keep another page out.
Every answer still allows the window page's origin, `desktop-window://app`, only, never `null`, in case Electron starts to check.
What keeps other pages from a share is:

- **The request's window and frame.**
  Before a `desktop-file` request is sent, the main process looks at it in the windows' session's `webRequest`, where Electron names the web contents and the frame that sent it.
  It cancels a request that no frame of the window's page, `desktop-window://app`, sent, before the runtime is asked, and one sent by a window other than the one the share was granted to, so neither a page of another origin in that session, a `data:` page included, nor another window reads a share, even with its grant.
- **The grant is the capability within its window.**
  A share's grant is 128 random bits, and no API carries it from one window to another: within its window, knowing it is the access, and the main process refuses it from any other window, as the first point says.
- **The windows' session.**
  The main process serves `desktop-file` only on the session the windows get, so a web view, whose partition is a session of its own, can't load or fetch a share.
- **The window page's Content Security Policy.**
  It lets the page frame its own origin only (`default-src 'self'`), so no page of another origin, `data:` included, loads in a frame of the window, and it allows connections to `desktop-file:` and nothing else (`connect-src desktop-file:`), so the page's script can't send what it reads over the network or any other scheme.
- **No other page in the windows' session.**
  The main process loads only the window's page there: it cancels any navigation of a window's frames, its own included, and any redirect of its page, to another address, and denies every new window a page asks for.
  The end-to-end specs check that every page in the windows' session is a window page while the app runs, and that neither a `data:` page in that session nor another window can read a share whose grant it has.

Three risks stay, and neither grants nor shares cover them:

- **Any module's runtime part can redeem a grant a compromised page asks for.**
  Every window part runs in the window's one page, so a compromised page can ask for grants for any module and send them to that module's runtime part, which can't tell them from its own window part's.
  A grant shows that the page asked for the file, not which part did.
- **A compromised renderer can send any path through the drop channel.**
  The main process can't tell a path the preload read from a real drop from one a compromised renderer made up, so it grants any regular file the app's account can read.
  The checks for a regular file, the real path, the identity, the limits and the page still hold.
  On Windows only a path on a drive is granted: one that names another computer or a device, such as `\\host\share\file`, `//host/share/file`, or one starting with `\\?\`, `\\.\` or `\??\`, is refused before the main process touches it, a link that leads off the drive before it is followed, and a file whose real path is off the drive, such as one on a mapped network drive, before it is granted, so a made-up path can't send the account's Windows credentials to another computer.

- **A compromised page can read any share of its own window.**
  Every window part runs in the window's one page, so a compromised page can load and read a file any of the window's runtime parts shared, until the share ends.
  The share still ends with its page, its window, its discard and its lifetime, and the main process serves only the file it was shared as, unchanged, and only to its own window's page.

## Files for a web page

A page in a module's web view gets a file only through the person's own choice, drop or paste, never through anything an agent sends, and only when the module's `webViews.json` says `"fileUploads": true`.
The choice itself is the permission: the host remembers no answer, and no module or agent can answer for the person.
Before a page gets a folder, the host asks the person, as [WEB-VIEWS.md](WEB-VIEWS.md#files-for-a-page) says.

## A web page's permissions

A page in a module's web view uses the camera, the microphone or the clipboard's content only when the module's `webViews.json` names it in `permissions` and the person allowed it for the page's site.
The module shows the question in its own window part, and the host remembers the answer for the site, apart from the answers above; no agent can answer for the person.
[WEB-VIEWS.md](WEB-VIEWS.md#asking-the-person-for-a-page) says how.

## Sites on the person's network

In an app with agents the person can open a named site on their network in the browser.
An agent needs approval for the exact origin in its workspace, even after a redirect.
The same approval lets other private pages of that profile request the site until the person takes it back.
The agent cannot take over the person's open network page.
[The network rule](WEB-VIEWS.md#a-site-on-the-persons-network) covers the address checks and the limit when a name changes its address between the lookup and the connection.

## A link that opens an app

A link in a module's web view opens another app only when the module's `webViews.json` says `"appLinks": true` and the person pressed it themselves.
The person is asked each time, for that site and that app, and no answer is kept; only a mail or phone link opens at once, when the person pressed that very link in the page.
The module shows the question in its own window part; no agent can answer for the person, and no agent's press opens an app.
[WEB-VIEWS.md](WEB-VIEWS.md#links-that-open-an-app) says how, and which links never open one.

## Open points

- Noldova Desktop's own card, its wait while the window is closed, and the remembered answers in its Settings aren't built yet; until they are, a request that no remembered answer decides and no answerer takes, as in an app without a permissions module, is `denied`, and the requesting module's log says why.
- The look of Noldova Desktop's own card and of the remembered answers in Settings is for Noldova to decide.
