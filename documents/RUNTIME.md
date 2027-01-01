# Runtime

**Scope:** The runtime: how it owns a data directory, its local protocol and its clients, how it starts and stops, the programs modules start, the state it keeps, the secrets it keeps for modules, and the work that holds back a quit.
What a module declares and contributes is in [MODULES.md](MODULES.md); the window and the main process are in [WINDOW.md](WINDOW.md).

## Ownership

- One runtime owns each data directory.
  An app's data directory is in the person's home folder, under the name the app's identity gives, unless the runtime is given another; development and test runs never use the person's.
  A `--data-dir=<path>` argument names another for any build.
  Without it, a packaged build uses the one in the home folder, and a development build uses the folder its identity's data-directory variable names, or else the checkout's `_build/data`; a packaged build ignores that variable.
- On macOS and Linux the data directory is private to the person's account: the main process, the launcher and the runtime make it when it is missing and close it to other accounts at every start, before they first use it, also when the folder was there before or a runtime already runs.
  [Who holds the data directory](#who-holds-the-data-directory) says what private means and how the folder becomes it.
  A client told not to start a runtime makes no missing folder.
  The folder that data from before the shell is moved to is made private and checked in the same way, before anything is moved into it.
  When that isn't possible, such as on a disk that knows no such rights, the runtime starts all the same and writes it to its log, once at each start.
- The runtime records that it holds the data directory as soon as it owns it, and empties the record right before it gives the directory up ([Who holds the data directory](#who-holds-the-data-directory)).
- The runtime takes ownership before it opens a database, activates a module, cleans up programs or publishes its endpoint, and gives it up last, after closing its databases and its log.
- Each step of the runtime's stop runs even when one before it failed, so a failed step never keeps a part from stopping or a database from closing; the runtime logs each failure and exits with its failure code.
- A part's stop has no limit, since it may be saving: one still going on after 5 seconds is named in the runtime's log, and so is the time it took once it ends.
  The parts that stop after it wait for it, so while one never ends, their `deactivateAsync` is never called, and what they would have saved in it is lost; the runtime closes neither its databases nor its log itself.
  When something is still open in the runtime, such as a timer, the runtime keeps the data directory; the main process then ends it at the stop timeout as the app quits, and an update fails because the runtime's process didn't exit.
  When nothing is open, the process ends by itself with exit code 0 once the log names the part, and the data directory is free.
- Once the runtime has stopped, with its parts' stops finished and its databases and log closed, its process ends by itself as soon as nothing is open in it.
  When something a part or a library left, such as a timer, still keeps it running 3 seconds later, the runtime writes the exit code the stop decided and the kinds of what is open, as Node's `process.getActiveResourcesInfo()` names them, to its standard error, and then kills its own process, so a leftover never holds up an update, which waits for the process to end.
  It doesn't call `process.exit()`, which waits for good for a file read that never comes back, such as one on a network drive that stopped answering; Node.js doesn't even list a stuck `readFile`.
  That can't cut a save in a database: the 3 seconds begin only after every part has stopped and every database has closed.
  A file write that a part starts and doesn't wait for in its own stop can be cut, so a part waits for its writes.
- Ownership is an exclusive transaction that the runtime's process holds in an ownership database of its own; nobody deletes that file to break a live lock.
- A starting runtime that finds the directory owned leaves it to an owner that has published its endpoint, and waits up to five seconds for one that hasn't, which is starting or stopping.
- A runtime started with `--settings-from <data directory>` that finds its own data directory empty copies every setting value and scope parent from that directory's shell database into its new database, and nothing else: no layout, window states, keys, permissions, secrets or module databases.
  It never opens the person's files with SQLite, since even a read-only open of a closed database adds `-wal` and `-shm` files beside it: it copies the database and its write-ahead log, if there is one, to `settings-source.sqlite` in its own data directory, reads the copy in one transaction, and removes it.
  When either file's size or modification time changed across the copy, or a file went while it was copied, it waits a moment and copies again, up to five times; any other copy error ends the copy at once and is written to the log with its cause.
  A source with no shell database, one it can't read, or one that changed during every copy is written to the log, and the directory starts with the defaults; a data directory that isn't empty never copies.
  An elevated instance on Windows starts its runtime so, with the person's data directory, as [WINDOW.md](WINDOW.md#run-as-administrator) says.
- The runtime publishes its endpoint atomically, naming the endpoint, its process, the program it runs from, the app's and the protocol's versions, and its build.
  A new owner removes the endpoint an earlier owner left before it listens.
- The device folder, in the operating system's local application data, keeps what belongs to the device rather than to a data directory: its random identity, its last appearance, and each installation's record and launch barrier ([BUILD.md](BUILD.md#stopping-for-an-update)).
  Devices that share a data directory keep their own state by that identity.

### Who holds the data directory

The record `ownership/holder.json` says which runtime holds the data directory, or held it when its process ended: its process id, start time, account and program, the data directory's and the ownership file's identity on the disk, and a random value.
Identity on the disk means the device and the file ID, so a folder moved to the same path is another folder.
The steps below run in this order, and a step begins only when what the one before it promises is true.

#### What is the runtime's own

The runtime uses the `ownership` folder only when it is a real folder of the person with mode `0700`.
In it, a `holder.json` that reads as a record is the runtime's, and so is an empty folder that a launcher left when it tried the mark.
The name `holder.json` is reserved while the file is empty: whoever made it, an empty one is the runtime's, never counts as data from before the shell, and is written.
The runtime deletes, renames and replaces nothing there.
It makes a missing `holder.json` only when nothing has that name, opens it, checks the open file itself and that the name still leads to it, and from then on empties and writes only that open file.
It changes the file only while it holds the ownership file, so two starts never change it at once.
Which record it is always comes from the open file, never from its path: right before the first change, and after the record is written, the path is compared with the open file, the folder and the ownership file, and a file the path no longer leads to isn't changed.
A record counts only when all of it is there, so one that is cut off is none, and the runtime publishes its endpoint only after its record is written to the disk, or after its log says that it has none.
A file that takes the name meanwhile keeps its contents, since the runtime's open file is another one.
Anything else at that place, such as a file, a link, a folder with other rights or a `holder.json` that isn't a record, also one a crash left half written, stays as it is and is never trusted.
While such a thing takes the record's place, the runtime starts without a record and writes the file's path to its log, and a hung runtime is ended only when the person says so.
The first start after it is moved away records again.
What stays is never read as a record: a record counts only as a file of the person with mode `0600`, one name and at most 64 KiB, in that folder.
Unrelated entries, also an unrelated `holder.json`, count as data from before the shell, as the rest of such a folder does.
On a disk that ignores case, a folder spelled another way, such as `Ownership`, is this same folder, and its entries are looked at once.
On Windows, which has no such modes, the folder and the file need only be a real folder and a real file.

#### Making the folder private, on macOS and Linux

Private means mode `0700`, the person as its owner and, on macOS, no entry that gives another account access.

| Step | What must be true when it is done |
|---|---|
| 1. Open the folder and read its owner, rights and access entries | When it is private already, nothing else runs and its record stays |
| 2. Set `1700` on the open folder | Other accounts are shut out, and the folder is marked as unfinished |
| 3. When a record names the open folder, or the runtime's record is empty, take the ownership file, read the record again, empty it, write that to the disk and give the ownership file up | The path still names the open folder and the ownership file that was there before it was taken, and no record there names that folder. An empty record is written to the disk again, since the start that emptied it may not have finished that. When another start or a runtime holds the ownership file, the record stays, and the work stops. A record that names another folder, as one in a folder that took its place does, stays as it is |
| 4. Write the folder to the disk | The mark and the emptied record last through a power loss |
| 5. Read the access entries, then set `0700` on the open folder and write it to the disk | The path still names the open folder, and no entry gives another account access |
| 6. Read owner, rights and access entries again | The folder is private, and the path still names it |

When a step fails, or the path names another folder, the work stops: the other folder and its record stay as they are, and the opened folder keeps `1700` or gets it back, so the next start does the work again.
When `1700` can't be set again after step 5, the folder can stay at `0700`; no earlier record names it then, since step 3 came first, the runtime that found this writes none, and the next start reads the owner, rights and entries again.
An app that ends in between leaves `1700`, or a folder that no earlier record names.
On a disk that drops the mark, a stopped repair can leave the earlier record in a folder at `0700`; the launcher tries the disk before it uses any record, and ends nothing by itself there.

#### Holding the folder

| Step | What must be true when it is done |
|---|---|
| 1. Read the folder's and the ownership file's identity, and make a missing ownership file first | The folder is the one whose rights were just checked |
| 2. Take the ownership file, and read both identities again | No other runtime holds the directory, and both are the ones from step 1 |
| 3. When the folder is private, open the record's file, empty it, write the whole new record and keep the file open | Both identities are still the ones from step 1, before the file is changed and after the record is written. The record names this process, or a process that ended, or there is none |
| 4. Open the log and databases, start the parts, publish the endpoint | The record is there before anyone can connect |
| 5. Stop: withdraw the endpoint, close the databases, clean up, close the log | The record still names this process, however long a step takes |
| 6. Empty the record, through the file kept open, and write that to the disk | Nothing is left to save, and the emptied record lasts through a power loss |
| 7. Give the ownership file up | The next runtime finds no record of this one |

When the record can't be emptied or that can't be written to the disk at the stop, the runtime doesn't give the ownership file up; the system does it when the process ends, and the stop fails.
So a record always names a process that holds the directory or has ended, and one that has ended is never found running, on Windows too.
When the start once finds another folder or ownership file at the path, while it makes the folder private or in step 2 or 3, it stops, also when the first one is back afterwards.
It stops as well when, right before the first change to a record, the path no longer leads to the `holder.json` it opened.
It opens no log, database or endpoint then, and the record there stays as it is, since it may belong to a runtime that holds that directory.
When the record can't be opened or written at the start, or the runtime can't read its own start time or program, it starts without one and writes it to its log.
A record that can't be opened stays as it is and counts as data from before the shell, so an installation that has its database starts, and a new one asks first.

#### Ending a runtime by its record, on macOS and Linux

| Step | What must be true to go on |
|---|---|
| 1. Before the wait, read the ownership file's identity and the record | Both could be read; one that is missing or unreadable never leads to an automatic end |
| 2. Wait | The same pair at every look; any other starts the 60 seconds again |
| 3. Read the record | The folder is private, the record names that same folder and ownership file, and it is the one that waited |
| 4. Try the mark in a new folder | The disk keeps `1700` |
| 5. Read the process | Its id, start time, account and program are the record's, the program is this app's own, and the directory is owned |
| 6. Read the record again | All of step 3 once more, so it is the one that waited |
| 7. End the process with those it started | The directory is still owned, and nobody cancelled |

#### Ending the runtime the app was connected to

| Step | What must be true to go on |
|---|---|
| 1. When the connection opens, remember the process, its start, the connection's token, the ownership file and the record's random value | The system names the process, and the value counts only from a record that names it |
| 2. After the wait, look whether the directory is owned | It is |
| 3. Read the discovery file, the ownership file and the process | The token, when there is a file, the ownership file and the start are the remembered ones |
| 4. Read the record | It has the remembered value, so that runtime hasn't let go; without a remembered value, the discovery file has to be there with the token |
| 5. End the process with those it started | Nobody cancelled |

Windows keeps the record for this comparison only.

## Endpoint and authentication

- Windows uses loopback TCP; macOS and Linux use a local Unix socket.
  The endpoint is never offered as a remote service.
- Besides its own endpoint, the runtime listens only where an app's runtime part opens a tool endpoint for its agents, on `127.0.0.1` with a token for each agent session, as [TOOLS.md](TOOLS.md#serving-agents-over-loopback) says.
- Clients authenticate with a token that the runtime makes for each start and keeps with its endpoint, readable only by the person's account.
  Its folder is the person's alone: on Windows the runtime replaces the folder's permissions with the person's, and on macOS and Linux it is private as the next point says.
  Binding to loopback alone is not authentication.
- On macOS and Linux the launcher makes that folder private before it reads the token, connects or starts a runtime, and the runtime makes it private again before it opens a database, starts a part or listens.
  Private means a real folder, no link, that belongs to the person, with mode `0700` and, on macOS, no access control entry that lets another account in.
  A folder that isn't gets mode `0700` and, on macOS, loses its access control entries, also those inherited from a parent folder, and is then checked again; one that is private already isn't changed.
  A disk that keeps no such entries can't remove any either, so there the second check alone decides.
  A launcher told not to start a runtime makes no missing folder.
  When the folder still isn't private, or its mode can't be set or a check fails, nothing starts and nothing is connected to: the window names the folder and shows it on request ([WINDOW.md](WINDOW.md#when-the-runtime-starts-again)), and the command line ends with the same sentences and exit code 5, `DataDirectoryUnusable`.
  The runtime's own refusal stands in its start log with the folder and the reason, and the launcher reads it there, so both say the same when only the runtime's check refuses.
  A folder that belongs to another account is refused as it is: neither its mode nor its entries are changed.
  A folder that isn't there and can't be made, as on a disk that takes no writes, stops the start with the system's own reason, unless the data directory belongs to another account.
  On macOS every line after the folder's own must read as an entry, so a line in another form refuses the folder, and so does a folder marked as having entries when none is read.
  A folder on a volume mounted with ownership ignored is refused as well, where every account acts as the owner of every file, and the log names the volume, which is read with `statfs` through the POSIX addon.
- On macOS and Linux each end asks the system which account the other end's process runs as, right after the connection opens and before it sends or reads a byte.
  It compares that process's effective account with its own and takes the connection only when they are the same.
  So root is refused by an app that doesn't run as root itself, and so is an account that can't be read.
  A process whose own real and effective accounts differ takes no connection at all.
  The terminal host does the same with the runtime, before it checks the program.
  The runtime closes such a connection without an answer and writes why to its diagnostics, and a client or a launcher ends with that reason and neither tries again nor starts or ends a runtime.
  The window shows the reason, and the command line ends with exit code 5, `DataDirectoryUnusable`.
  On Windows the loopback connection has no such check.
- On macOS and Linux a launcher connects only to the socket in the data directory it was given, whatever path the endpoint file names, and so does the runtime with its terminal hosts.
  The published path must name that very folder, in any spelling of it, and the socket's own file name.
  A published address that is a loopback port, a relative path, another folder or another file name, and a socket that is a symbolic link, end the connection the same way before it is made.
  A record like that whose process has ended is a leftover, as after a data directory was moved, and doesn't stop a start.
- The window gets neither the token nor the socket; the main process speaks for it.
- The token keeps out other clients, not other programs running as the same person.
- A part tells the main process's requests apart with `context.client === ShellClients.mainProcess`; what that proves differs by platform, as below.
  When a client of the runtime's own build names itself so, the runtime finds the connection's process, from the Unix socket's peer on macOS and Linux and from the loopback connection's owner in the TCP table on Windows.
  It answers the handshake only when that process didn't start with `ELECTRON_RUN_AS_NODE` and runs the runtime's own program file, or on Linux a program and an `app.asar` with the runtime's own content.
  Otherwise it answers `Unauthorized` with its handover and writes the refusal to its diagnostics; like another build's client, the connection may then only stop the runtime.
  So the same build's main process run from another copy of the program, such as one moved to Applications from a disk image while its runtime still runs from the image, stops that runtime and starts its own; a second refusal fails with a message.
  No other name is checked, and neither is another build's client.
- **macOS:** the runtime reads the peer's audit token, its process id and the process version that changes when the process runs another program, before and after it reads the program and the starting environment, `KERN_PROCARGS2`, and refuses the connection when the token changed between them.
  It keeps that token, and ends the connection when a later message comes from another one, so only the checked process can send on it.
  A process that shares the socket, by forking or by passing it, can still read the events the runtime sends on that connection; this stays open for now.
- **Windows:** the runtime reads the process that owns the loopback connection in the TCP table and refuses it when it started after the connection was made, so a later process given that process id doesn't pass.
  The environment it reads is the process's live one.
  A script the app's program runs in Node mode can delete `ELECTRON_RUN_AS_NODE` from that environment before it connects, so on Windows the check doesn't keep the app's program in Node mode out until the runtime gets its own program and the `runAsNode` fuse is turned off.
- **Linux:** the runtime reads the process id from the socket's peer credentials through its native addon, and the process's start time from `/proc/<pid>/stat`, as it accepts the connection, before any message; it reads the start time again with the environment and after its checks, and refuses the connection when it changed, so a later process given that process id doesn't pass.
  A process that connects and then runs the app's program with `execve` keeps its process id, its start time and the connection, so it passes as that program; Linux gives no value that changes with `execve`, as macOS's audit token does.
  Likewise, a filesystem the person mounts and serves themselves, such as their own read-only FUSE mount, can serve other content for the same file after the check, while the runtime keeps the digest it read, so the read-only rule below doesn't keep a changed `app.asar` from such a mount out.
  The program, opened through `/proc/<pid>/exe` and refused when that link names a deleted file, passes when it is the runtime's own file by device and inode, as in a Debian install; otherwise it must have the same size and SHA-256 digest, as the main process of an AppImage has, which runs from another mount of the image than its runtime.
  Electron makes no `app.asar` check on Linux, and it reads `app.asar` through a descriptor it keeps open rather than by mapping it, so the runtime lists the process's descriptors in `/proc/<pid>/fd` and takes those that name `resources/app.asar` beside the process's program: they must name exactly one file, none of them deleted, that is the runtime's own `app.asar` beside its own program by device and inode, or one with the same size and digest that the runtime opened through the descriptor.
  Such a copy passes only from a filesystem mounted read-only, by its superblock's options in `/proc/self/mountinfo`, as each FUSE mount of an AppImage is, since a writable copy could be replaced after the check.
  When the runtime itself runs from a writable folder, as an AppImage does with `APPIMAGE_EXTRACT_AND_RUN` or without FUSE, a writable copy passes too: whoever can replace that copy can replace the runtime's own files as well, so a read-only copy would add nothing.
  A process that holds no such descriptor passes only where the runtime has no `app.asar` beside its program, as in development.
  A runtime started from an AppImage reads its own program and `app.asar` as it starts, so a connect reads only the other process's files: on a Linux test machine with 8 cores, the sample app's 229 MB program took 163 to 257 ms and its 16 MB `app.asar` 15 to 30 ms through the AppImage's mount.
  The runtime keeps those digests for a file on a read-only filesystem by device, inode, size and modification time, so a later connect from the same mount reads nothing; a Debian install's main process reads nothing either.
- On every platform, code injected into the main process, or a debugger attached to it, passes the check; on macOS and Linux so does native code that rewrites the process's starting environment.

## Messages

- A connection opens with an authenticated handshake that names the protocol version.
  Requests then get their answers by correlation, and events reach every connected client, or one window of one connection.
- A request the main process forwards for a window carries that window's id, which a reload keeps, and its key, which a restart keeps, and `desktop.runCommand` passes both on to the command's handler.
  A part's handler reads it with the request's connection and its client, `ShellClients.mainProcess` for the app and `ShellClients.commandLine` for the command line.
  The command line's requests carry none, and neither do the settings, recent-command and notification requests the main process makes for the device, which the runtime answers itself.
- The main process sends `desktop.windowKeys` each time it connects, with the key of every window it will bring back, open or kept for a restart; the runtime adds the key each of its requests names, drops a forgotten window's key, and gives the set to each part's `onWindowKeys`, as [MODULES.md](MODULES.md#several-windows) says.
  It refuses the method from any other client, or from a window.
- The main process sends `desktop.windowClosed` when a window closes for good, its web contents destroyed, with the window's key and whether it forgot the window, since it closed while others stayed open; a reload, including one after a page crash, sends nothing.
  The runtime then cancels that window's requests still running, tells each active part `{ connection, window, windowKey, isForgotten }`, after every request the window sent before it has reached its handler, answers any later request from that window with `NotFound` and sends it no more events.
- Each page a window loads names itself to the main process with an id of its own before any of its requests, and its requests carry that id.
  When the next page names itself, or the page's renderer goes, the main process cancels the old page's requests still running, so their signals abort, including one the old page sent after the load started; a later request from the old page is answered `Cancelled` at once.
  A navigation the window prevents loads no page, so it cancels nothing.
- Each request also carries a number its page gives it, so a window part cancels one request alone by aborting the signal it gave `requestAsync`.
  The window rejects that request at once with `Cancelled` and drops a later answer, and the main process aborts the request's signal, so the runtime cancels the handler; a signal that aborted before the call sends nothing.
  The main process takes a cancel only from the window's current page and for that page's own request, and forgets a request's number once it is answered.
- The main process also gives each page a serial of its own and sends it with the page's requests as `page`, which a part's handler reads beside the window; the runtime ends a page's file grants by it, as [File grants](#file-grants) says.
- A module's web view calls go to the main process as `desktop.webViewCommand`, sent only on its connection; the main process answers each with `desktop.webViewAnswered`, sends its views' events with `desktop.webViewEvents`, and the runtime takes both only from that connection, as [WEB-VIEWS.md](WEB-VIEWS.md#the-runtimes-controls) says.
- A module's secret calls go to the main process as `desktop.secretCommand`, sent only on its connection, and the main process answers each with `desktop.secretAnswered`, which the runtime takes only from that connection, as [Secrets](#secrets) says.
- A module's trash calls go to the main process as `desktop.trashCommand`, sent only on its connection, and the main process answers each with `desktop.trashAnswered`, which the runtime takes only from that connection, as [The system's trash](#the-systems-trash) says.
- The main process passes the app's own microphone with `desktop.microphone`: its start, each piece of sound and its end, each with the start's number; the runtime takes it only from the main process, hands it to the one part the app names, answers whether that part took it, tells that main process with `desktop.microphoneReceiverLost` when the part stops receiving, and ends it when that connection closes, as [MODULES.md](MODULES.md#the-apps-own-microphone) says.
- The main process sends the whole list of the app's windows with `desktop.appWindowsChanged`, and of its shortcuts with `desktop.appShortcutsChanged`, as it connects and whenever one changes; the runtime takes both only from the main process, gives them to each runtime part's `appWindows` and `shortcuts`, and empties them when that connection closes, as [MODULES.md](MODULES.md#the-apps-own-windows-and-keys) says.
- The main process reports its main window, the first of its windows still open, with `desktop.mainWindowChanged`, a `MainWindow` of its `title`, whether it `isVisible` and whether its page `isPainted`, as it connects and whenever any of them changes, a page that paints after its window was shown unpainted included, and an empty title that isn't visible once no window is open; the runtime takes it only from the main process, forgets it when that connection closes, and answers it to any client with `desktop.mainWindow`, or null before one is reported.
- `desktop.agentControl` answers an `AgentControlState`, whether agent control is stopped and whether any agent session is open, and `desktop.agentControlChanged` carries it on each change, as [TOOLS.md](TOOLS.md#events) says.
- When an authenticated connection closes, by a command ending, the app quitting or the main process crashing, the runtime tells each active part `{ connection, window: null }` once; a connection that reconnects is a new connection.
- Protocol owns the frames, their size limit, deadlines, cancellation and disconnection.
  A request or answer over the limit fails with `FrameTooLarge` and the connection stays open; an event over the limit is logged once and sent to no client.
  A request's or a handshake's id is at most 256 characters; an answer the runtime can't send with its id goes with a null id, and one it can't send at all closes the connection.
  A client's ids are its name, a colon and a number, so `RuntimeClient.connectAsync` refuses a name over 239 characters before it connects.
- A client answers a request it couldn't send, or whose connection ended first, with `Disconnected`; a request without an answer in time on an open connection fails with `Unavailable`.
- When its connection ends, the main process connects again at once; each further end within 30 seconds of being ready waits 1, 2, 4 and then 8 seconds first, and the sixth stops and shows why.
  Before each reconnection it writes a line to `logs/main.log` saying whether the runtime or the main process ended the connection.
- `desktop.modules` answers each module's status in the order the runtime activated them, with the modules it optionally depends on as `optionalDependencies`, apart from its `dependencies` and only when it has some; an optional dependency never blocks a module, and the runtime's log names each one a module runs without and why, as [MODULES.md](MODULES.md#optional-dependencies) says.
- `desktop.switchesHandled` answers `null` once the runtime has handled every change of a module's switch made so far; the `desktop.modulesChanged` events of these changes come before the answer.
- Noldova Desktop checks the envelope without knowing modules' models.
  The runtime routes only methods that active parts registered, and the owning part checks the payload and reports failures as the organization's code standard, `https://github.com/noldova-com/.github/blob/main/standards/CODE.md`, says for data contracts.
- A handler's error that is neither a method failure, a protocol error nor a JSON reading error is answered `Internal` with a fixed message, and the runtime writes the method and the error, with its stack, to its log.
- Five places catch every failure, each because the value comes from a module and can fail in any way, and each logs or rethrows what it doesn't handle:
  - a permission request that can't be read is denied, and the denial and its error are logged to the tool's log (`PermissionCenter`);
  - a permission request's risk that can't be read counts as high and is logged to the tool's log (`RunningToolCall`);
  - an error that can't be described is logged as such (`RuntimeServer`);
  - a tool detail that can't be inspected is logged as unwritable (`ToolRegistry`);
  - the secret write queue only orders writes, and each caller still gets its own write's failure (`MachineSecretBackend`).

## Builds and lifetime

- The first client may start a runtime, and later clients attach only to a runtime of their own build.
- A build is newer when the app's version is higher; between builds of the same version, the one that is starting takes over.
- A newer build takes over a directory that an older build's runtime owns: it asks the older runtime to stop, the person chooses whether to wait for its work or stop it ([Work and quitting](#work-and-quitting)), and then the newer runtime starts.
  An older build that finds a newer runtime hands the person over to the newer build instead of starting.
- So that every build can stop every earlier one, every build keeps this exchange from protocol version 1:
  - A handshake from another build, of any protocol version, is answered with `BuildMismatch`, naming the runtime's build and its program.
  - That connection accepts only `desktop.stop`, with the policy "only if idle" or "stop the work".
  - "Only if idle" with work in progress is answered with `Conflict`, listing the work; otherwise the runtime answers, cancels its work and stops.
  - A request cancelled before the runtime acts on it stops nothing.
- A client of the same build may also ask the runtime to keep running while another client is connected; the runtime then touches no work and answers how many clients keep it.
  The main process's quit asks this way, so one client's quit never cancels work another client may be using.
  While another connection is still in its handshake, the runtime answers only once that has ended, at the latest after its 5 seconds, and looks for clients and work then, so a client that is just connecting keeps it too.
  It doesn't wait for a connection that opens meanwhile: one still in its handshake at that moment keeps the runtime as a client does.
- Once a runtime has decided to stop, it admits no client: it closes a connection that is still in its handshake, and each new one, without an answer, so that client waits until the directory is let go and starts its own runtime.
- A runtime of the same build can be asked to prepare for an update with `desktop.update`, which [BUILD.md](BUILD.md#stopping-for-an-update) describes.
  It keeps refusing new clients until the update ends: it watches the installation's folder, so it notices the launch barrier going at once, and checks every 5 seconds whether the barrier's holder still runs, so it notices a holder that has gone before the handoff within 5 seconds; Node can't wait for the exit of a process it didn't start.
  A folder that can't be watched fails `desktop.update` with `Unavailable`, and a watch that fails later ends the update, failing `desktop.update` too if it hasn't answered.
  On macOS it starts no watch and compares the folder's entries every 100 ms instead while the update is prepared, since closing a macOS folder watch holds the process until the system answers.
  The main process follows the same folder in the same way, only while it has no runtime connection, and quits once another main process's update sets the barrier to `Closing`, or to `HandedOff` for a version other than its own build's.
  `HandedOff` counts too: a main process the holder doesn't know of, because recording itself failed, would otherwise keep running the installation's files while the installer replaces them; a main process of the version being installed, which the installer starts, keeps running.
- A stop cancels the runtime's work, answers its waiters, writes its state and closes its resources; an answer to a stop doesn't prove that the process ended.
- Clients reconnect from what is kept, not from the events they missed.

## Starting a runtime

- The runtime never keeps the files, sockets or pipes of the client that started it.
- On Linux and macOS a launcher starts the runtime through the runtime's POSIX addon, with no shell: the runtime starts in a session of its own with every descriptor but its standard ones closed.
  On Linux the `close_range` system call closes them; where it fails, and on macOS, each one below the soft limit of open files, at most 65,536, is marked close-on-exec, so starting the program closes it.
  The addon's forked processes never call `close()`: Electron's main process replaces it with Chromium's check, which aborts a process that closes a descriptor Chromium owns.
  The addon names `close_range`'s number itself when the C library it is built against names none, as the older glibc of the release builds' Linux sysroot doesn't.
- **Open point:** how the Windows launcher keeps inherited handles from reaching the runtime.
- On Linux an app that runs from an AppImage starts the runtime from the runtime's own copy of the image, so the runtime keeps its files after the client quits.
  The launcher mounts the image again through the addon with `--appimage-mount`, with no shell, reads the mount's folder from the mount's output, starts the runtime from the mount with the read end of the mount process's keepalive pipe as its standard input, and then ends the mount process.
  The AppImage runtime keeps a mount while its keepalive pipe has a reader, so once the mount process has ended, the mount lasts while the runtime, or a process that inherited its standard input, still runs, whether the runtime stops or crashes.
  While the launcher hands the mount over, a copy record in the logs folder, `copy-<id>.log` beside the start log `start-<id>.log`, names the launcher by its id and start time from before the mount process starts, and the mount process by its id and start time once it has started, so a launcher that dies before it ends the mount process leaves it to the next start; the launcher removes the record once it has ended the mount process.
  Until the record names the mount process, the next start finds it by its standard output, the record's `copy-<id>.log.mount`.
  The launcher reads that output again each time the logs folder changes, and checks every 100 ms only whether the mount process still runs: the mount process isn't a child Node.js started, so its exit has no event.
  A start that can't list `/proc` keeps such a record and its `.mount` file, and writes why to its diagnostics, so a later start that can list it ends the process and removes both.
- When the image can't be mounted, the mount names no folder within 10 seconds, its process holds no single pipe to hand over, or the client runs from an extraction, the launcher extracts the image into a `desktop-runtime-` folder in the temporary folder instead.
  Its copy record names the extraction and the process that holds it, the launcher until the runtime has started and then the runtime, by its id and start time.
- The runtime removes its own extraction and copy record when it stops, and when its start fails once it owns the data directory.
  A record that still names a mount process is left for the next start, which ends that process once its launcher no longer runs.
  After a crash, the next runtime's start removes a recorded extraction, or ends a recorded mount process whose id and start time still match, only when the record's holder no longer runs.
  It keeps the record of an extraction outside its own temporary folder, for a runtime with that temporary folder to remove.
- No launcher starts a runtime while its installation's launch barrier holds.
- A runtime stops on its own in three ways.
  Once its first client has connected, it stops when it has had no connection and no work for its idle grace, 30 seconds unless its launcher gives another.
  Until then the idle grace doesn't count, so a first connect that comes late on a busy machine still reaches it; a runtime that no client reaches within its launcher's launch timeout of publishing its discovery file, 20 seconds by default, stops instead, writes why to its standard error and exits with code 1; with work in progress then, it stops once the work has ended, unless a client has connected by then.
  A runtime that no client has reached also stops, and writes why to its log, once the process that started it is gone, as when an app quits or crashes right after its launch.
  It looks once after its start work and then every second until the launcher has connected, at the process `logs/start-<id>.log.waiting` names, and compares that process's start with the one it first saw, so another program that took the id later doesn't count as the launcher.
  When a look fails, since the file or the process list can't be read, it looks again a second later, as Windows can refuse to read a file that is just being removed.
  When 20 looks in a row fail, it writes why to its log.
  Then, and when the file is gone, since the launcher connected or gave up, it looks no more and the launch timeout stands.
  The launcher removes the file only once it has taken the connection, and leaves it when the app is already closing by then, so a runtime also stops without its idle grace when that process ends while it is still connecting and nothing else is connected or working.
  When a client is still connected or work is in progress, also before any client has connected, it stops once that has ended, however long it takes, unless a new client has connected since; then its idle grace counts again.
  It writes that to its log when it finds the process gone.
  An app that quits before its connection arrives asks the runtime to stop if it is idle and no other client uses it, and then closes the connection.
  A runtime that stops with no client connected first closes its endpoint, so a launcher that comes then connects to none of what is ending, waits until the directory is let go and starts its own.
  When the runtime that launcher had started itself exits without a reason and nothing owns the directory, the launcher starts one once more and logs that it does.
  That is for a runtime that left because the directory was still owned, but the launcher can't tell it from one that crashed without a word, so it starts that one once more too; a second such exit is reported.
- A launcher waits 20 seconds for a runtime it can attach to, and up to 60 while the data directory is owned, so a busy machine isn't reported as a failed start; a runtime that exits first is reported at once, with the reason from its start log.
  During startup the runtime writes its process id, a count and the current operation to `logs/start-progress.txt`, and removes the file after publishing discovery or stopping.
  It renames the file before deleting it: Windows refuses to open a file that is being deleted, and the launcher would take that for a failure.
  During a migration the launcher passes a `StartExplanation` with the text from `LaunchSettings.updateExplanation` (by default `desktop.product.updateExplanation`) to the startup listener and marks it visible after three seconds in that operation.
  The launcher checks at least once a second.
  When a runtime the launcher didn't start still holds the directory after a quarter of the limit, 15 seconds, the window's quiet line says that the app is still closing and opens as soon as that's done.
  A restore of a backup reports once a second as long as it runs, through its copy and its full checks, so it is waited for however large the database is.
  A copy reports each 1,024 pages, writing at most once a second except when the operation changes.
  A separate worker runs the full SQLite integrity check on the read-only temporary online copy; a clone is checked after the start instead.
  The launcher waits without a deadline while the runtime owns the directory, its process is alive and the check has its own permission file beside the progress file.
  The worker must return a single `ok` and exit successfully.
  An error, a bad result or an exit without a result leaves the copy unpublished.
  A second launcher waits for the same runtime.
  A single permission file covers the copy and its verification, so quitting can withdraw permission even when the operation changes.
  Quitting renames that file.
  The runtime checks for cancellation between copy steps and before verification.
  A check already running can finish.
  The runtime discards a cancelled copy and stops before applying the pending migrations.
  A later start can try again.
  Before each migration the runtime writes 900,000 after the count, giving that step 15 minutes to finish.
  The step's end is written at once too, so a quick migration doesn't leave the longer wait standing for a stall after it.
  A launcher that comes while such a step runs, such as a second client, waits the rest of its announced wait, counted from when the file was written, as long as the data directory is owned and the process the file names still runs; a file an exited runtime left, or one whose process the launcher may not signal, gets only the 60 seconds.
  A file dated in the future, as after the clock was set back, counts as written now, so that wait never passes the announced one.
  A runtime removes leftover backup permissions, including cancelled ones, when it takes ownership.
  A runtime removes the file an earlier start left as soon as it owns the directory and has opened its log, and the launcher then goes back to the 60 seconds, so another runtime's step never holds it.
  A progress file the launcher can't read, such as one locked or replaced by a folder, counts as no progress, and the 60 seconds stand; the launcher writes why to its log once per wait.
  A missing file is the usual case and isn't logged.
  Whenever the launcher finds that file changed since it last read it, which it does each time it wakes and at least every 60 seconds, the 60 seconds start again, so a large database's backup or migration that keeps moving is waited for however long it takes, while one that stops moving counts as hung within twice that time; the file an earlier start left counts only once it changes.
  A runtime that still owns the directory and can't be reached at those 60 seconds is hung, such as one left behind by a quit while a reply hung.
  On macOS and Linux the launcher ends it by itself, with every process it started, and starts a runtime as when none runs, but only when the runtime's record proves the process, as [Who holds the data directory](#who-holds-the-data-directory) says.
  A runtime that took a connection and closed it during the handshake was reached, so the launcher never ends that one by itself, however long it waits.
  When it can't tell which runtime that was, because the record couldn't be read before the attempt or didn't read the same after it, it spares the next one it reads too, and ends only one that came after.
  The 60 seconds count for one record: they start again when the record changes, comes or goes, as when another runtime takes the directory over.
  Otherwise, and always on Windows, it ends nothing by itself, and the app shows that it is still running in the background and doesn't answer.
  "End it and open" is there when the process is known, from the record or else from the discovery file, and it started no later than that file was written, belongs to the person and runs this app's own program; the message names its id, and its program when the name differs from the app's, with the full path in the tooltip and in the log.
  The press checks the same process again right before it ends it, on Windows while it holds the process open, so its id can't pass to another.
  When it isn't the same any more, or can't be ended, the message has no button and says to restart the computer and open the app again.
  "Cancel" leaves the process running and quits the app.
  On Linux, an executable replaced or removed since the process started, as a package update does, which the process's `/proc` link shows with ` (deleted)` after its path, still counts as the same program.
  The command line reports the limit and ends with its exit code for a failed start.
- As the app quits, the main process asks the runtime to stop and then waits up to the stop timeout for it to let go of the data directory; a runtime that still owns it then is ended the same way, so a hung reply or command doesn't keep it running.
  The runtime it ends is the one the main process was connected to before the wait, so a runtime another client starts during the wait, such as the command line or an update, is left running.
  A launcher that connects to a runtime asks the system which process is at the other end, and remembers it when it belongs to the same person and runs the app's own program; it ends only that process, as [Who holds the data directory](#who-holds-the-data-directory) says, and otherwise leaves the runtime running and writes why to its log.
  A launcher that never connected ends, on macOS and Linux, the process the runtime's record names, by the same steps as at the 60 seconds above and only when the record is the one it read before the wait; on Windows it ends nothing.
  It waits only after a stop the runtime accepted, or one that failed for a reason other than work in progress or a lost connection: a runtime kept for another client, one whose work the person chose to keep, and one the main process can no longer reach are left running, and the next start ends the last if it is hung.
  It watches the data directory's `discovery` folder, or its nearest existing parent until the folder is created, from before its first read, and reads the discovery file again only when that folder changes; once a watch starts it looks again, so a folder created meanwhile moves the watch down to it and the file is read again at once.
  A watch can also miss a change, as a macOS folder watch can under load, so every 100 ms it also compares the folder's entries, each one's name, file ID and modification time, with those it read when its last wait ended.
  On macOS it starts no watch and only compares the entries: closing a macOS folder watch holds the event loop until the system has rebuilt its event stream, which took up to 33 seconds on a busy machine and held the main process's startup that long.
  An entry it can't read, such as one Windows is still deleting, counts by its error instead, so it neither ends the launch nor wakes the wait while the error stays the same.
  It reads again when any of them changed or the folder appeared; a file renamed into place gets a new file ID even where the clock is too coarse to move a time.
  A watch that can't start, such as at the system's limit of watches, or that fails later doesn't end the launch: the launcher writes the reason to its log once, closes the watch and, as editors do, reads again every 100 ms instead; an AppImage mount's folder is watched and falls back in the same way.
  Neither a runtime's exit nor the ownership lock's release changes a file, since the runtime it starts isn't a child Node.js keeps, and SQLite's lock is a byte-range lock: so while it waits it checks every 100 ms only whether the runtime it started still runs and, once that runtime is gone or it started none, whether the data directory is still owned, and reads again when that changes.
  A launcher taking over waits for the older runtime's lock the same way.
- The runtime's standard error is its launcher's start log, `logs/start-<id>.log`, for as long as it runs.
  A launcher that reaches the runtime it started, by its process id, renames that start log to `logs/runtime.errors.log`, after the earlier one's last 1 MiB is written, redacted, to `logs/runtime.previous.errors.log`, so what the runtime writes there later, such as the failure it ends with, is still there after it ends; the runtime keeps writing to the renamed file.
  When the earlier one can't move aside, the start log stays under its own name, and the next runtime's start removes it.
  A launcher that reaches another runtime, or none, removes its start log, as it does after it reports why the runtime exited.
  When the launcher can't write in the data directory, or the runtime exits while starting, the launcher tries to write 1 MB in the `logs` folder, under a start log's name, and removes it at once; a file that can't be removed goes at the next start, as an abandoned start log does.
  When that write is refused for want of space, the launch fails with `LaunchSpaceException`, which names the drive and the space to free, and the first failure goes to the launcher's log.
  Before starting a process, the launcher writes its process id to `logs/start-<id>.log.waiting` and removes that record when it finishes connecting or gives up.
  When another runtime opens its log, it leaves a start log alone while the recorded launcher is running, so a waiting launch can take over if the first runtime exits before publishing discovery.
  It removes a record left by an exited launcher even if the start log is gone, but leaves an empty record without a log alone because the launcher may still be writing its process id.
  A runtime started with a named log checks that the file still exists as soon as it takes ownership, before opening the database or publishing discovery.
  If the log is gone, it releases ownership and exits with the same code as a runtime that lost the race for the directory.
  This keeps a competing launch from starting after the runtime both clients joined has quit.
- A launcher taking over waits for the older runtime to stop for as long as that stop may take: 18 seconds for its programs, which end together, when the grace and each wait take as long as they may, plus 10 for the rest of its stop; then it waits its 20 seconds again for the runtime it starts.

## Programs modules start

A runtime part starts a program only through its context, and the runtime, not the part, owns and ends it.

- **Finding it:** a name is searched for on the program's PATH, an absolute path is used as it is, and any other path is refused.
  A candidate counts when it is a file, one the person may run on Linux and macOS, or, on Windows, a link that `stat` refuses with `EACCES` or `EPERM`, as an app execution alias such as the Store's `pwsh.exe` reads; a folder, a link to nothing and a link loop don't count.
  On Windows a PATH entry may be in double quotes, which an entry holding a `;` needs: a quote opens only at an entry's start, the `;` inside the quotes is part of the entry, the outer quotes are not, and a quote left open runs to the end of PATH.
- **Batch files:** a Windows `.cmd` or `.bat`, always found with its extension, is traced to the program it runs, which then starts with no shell, only when the file is exactly one of three forms: the one line `@"%~dp0\<path>.exe" %*`, which starts that `.exe`; npm cmd-shim's shim for a program without a shebang, which starts that `.exe`; or its shim for a Node.js script, which starts `node.exe` (beside it, else on the PATH) with the script.
  Runs of blanks and the line endings may differ, but nothing may sit between the target and `%*`, and a shim with variables, fixed arguments or any other line is not traced.
  Only a batch file that can't be traced runs through `cmd.exe /d /s /c`, each argument escaped twice against cmd's parsing, and it refuses an argument holding `%`, `"`, `!`, a line break or a NUL character; that fallback is the one security exception.
  Prompts and other user text never go on a command line: they go over standard input or the protocol.
- **Verbatim arguments:** on Windows a request may ask for its arguments as they are, which the runtime joins with spaces and passes with no quoting or escaping, so a module can give `cmd.exe /d /s /c "<command>"` a command with its own quotes and operators, as Node.js's `shell: true` does; a list of arguments writes each `"` as `\"`, which `cmd.exe` doesn't read as an escape.
  The program's own path goes ahead of them in quotes, so a path with a space, such as one under `Program Files`, still names the program and leaves its arguments where they are.
  The start refuses verbatim arguments for a batch file, traced or not, which `cmd.exe` takes in its command instead; on macOS and Linux they change nothing, and each argument reaches the program as it is.
- **Secret input:** on macOS and Linux a request may give the program a secret, such as an API key, on its file descriptor 3, so the secret never sits in the environment or the arguments that the program's own commands and servers inherit.
  The runtime takes the secret from the request when the start begins, so a secret input serves one start and a second start with it fails with `SecretInputSpentException`.
  Once the program has started it writes the secret and a line break and ends the pipe; when the start was aborted or the module or the runtime began to stop by then, it ends the pipe unwritten, and the abort or the stop ends the program.
  When the runtime can't start the write, it ends the pipe, stops the program and, only once the stop is done, fails the start with `ProcessStartFailedException`; the stop is the one every program gets, so a program that refuses to end is left, with a line in the log, once its forced end and its limit have passed.
  A program that reads a descriptor named in a variable, such as Claude Code's `CLAUDE_CODE_API_KEY_FILE_DESCRIPTOR`, gets that variable from the request's environment.
  The program must read descriptor 3 to its end and close it before it starts any program of its own, since a program it starts first inherits the descriptor and the runtime can't take it back; a module gives a secret input only to a program it knows does that.
  The secret is never in the program's record, the list of running programs or the runtime's log, the request's object holds no field with it, and it shows as `[secret input]` in JSON and in Node.js's inspection.
  A write that fails, such as one to a program that ended before reading a secret larger than the pipe holds, is logged without the secret; a secret small enough for the pipe's buffer can be written with no error even when the program never reads it.
  On Windows, where the programs this is for don't read such a descriptor, the start refuses a secret input with `SecretInputRefusedException`.
- **Responsibility:** on macOS a program a part starts has the runtime as its responsible process, which runs the app's executable and is its own responsible process, never a terminal that started the app, so the system's privacy permissions name the app; [ARCHITECTURE.md](ARCHITECTURE.md#code) says how the runtime's start disclaims responsibility.
- **Environment:** a program gets only the variables it needs: the system's basic ones, the runtime's variables the request names, and the request's own.
  The system's basic ones are `PATH`, `TEMP`, `TMP` and `TMPDIR`, then on Linux and macOS `HOME`, `LANG` and `LC_ALL`, and on Windows `SystemRoot`, `windir`, `PATHEXT`, `ComSpec` and `USERPROFILE` and the system's usual folders, `SystemDrive`, `LOCALAPPDATA`, `APPDATA`, `ProgramData` and `ProgramFiles`, each when the runtime has it.
  The list ends there because those are where the system and its programs live; Windows' other variables, such as `COMPUTERNAME`, `USERNAME` and `USERDOMAIN`, describe the machine or the person, and a program gets one only when its request names it.
  A part that wants the person's current environment, such as the PATH a new terminal would have, reads it with `context.readEnvironmentAsync` and gives it as the request's environment, as [ARCHITECTURE.md](ARCHITECTURE.md#code) says.
- **Record:** each program has a record in Noldova Desktop's database while it, or anything it started that the runtime follows, runs, with what proves its identity: its process id, its program, its start and the boot it ran in.
  A process belongs to a record only when that identity matches; a reused process id is never enough.
  A start or an end never waits for its record: a thread of the runtime's writes the records, as [State](#state) says.
  A record that can't be saved is logged once until saving works again, and the program runs on; the runtime keeps the record and writes it whole the next time it records which programs run, every 5 seconds.
  A program that ends before its record was handed to the thread leaves none, and a removed record never comes back.
- **Ending:** on macOS and Linux a program leads its own process group and is ended through it; on Windows the runtime puts the program in a job object of its own as it starts, and ends the program's tree and every process in its job through the system's own functions.
  On macOS and Linux a program makes its group just after it starts; a program stopped before then is signalled itself, once the process table shows its process with the program's start, and counts as ended only once that process has gone.
  Such a program has no jobs to hang up, and a program an earlier runtime left running outside a group of its own is killed itself in the same way.
  A process that ends between that read and the signal could leave its id to another process, which the signal would then reach; that window lasts only as long as the read.
  On macOS a group whose members have all ended but are not all reaped yet refuses the signal, so when a program's group refuses it, the runtime signals the group again once the program's exit has come: at once for a group ended after its program failed, and otherwise as the exit comes, within the same grace period as the other groups, or at its end.
  A refusal after that is reported only when the process table shows a process in the group that has not ended, one the runtime may not signal; a group that holds only ended processes counts as ended.
  A program the runtime keeps after a clean exit has no exit to wait for, so its group's refusal is reported at once.
  Whatever still runs after a grace period of 3 seconds is killed, and the runtime's log names what had to be killed.
  The grace period covers what the program started too: on Windows, once the program has exited, the runtime reads the process table again until what it started has gone or the grace period has run out, and kills only what still runs then.
  While it ends a program the runtime asks every 50 ms whether its processes are gone, on every system: the processes aren't children Node.js started, so it has no exit event for them, and waiting on a process group on macOS and Linux, or on a process handle on Windows, would need a native wait that Node.js doesn't offer.
  When a program exits, what its group or job still holds is ended at once if it failed, and when its part's programs end if it exited cleanly; until then `desktop.programs` still lists it.
  The program itself is never among what its job still holds: Node can report the exit a few milliseconds before Windows does, and Windows can list an exited process in its job a moment longer, so the runtime waits for Windows to report the program's exit, up to the end wait, before it reads the job, and the job then leaves the program out.
  On Windows a program that exited cleanly is kept only while its job holds something: a process that ends just after the program, such as the console host Windows starts for it, can still be in the job and the process table when the runtime reads them, so the runtime watches the job for up to the end wait and, once it empties, removes the program and its record; a job that still holds a process then keeps the program until its part's programs end, and a stop ends a kept program without waiting for its job to empty.
  A module gets what its cleanly exited program left as `OwnedProcess.left`, which says when the last of it ended and can stop it before the part's programs end.
  On Windows `left` first waits up to half a second for the job to empty, so that such a console host isn't taken for something the program left; on macOS and Linux a group that holds only ended processes at the first read counts as nothing left.
  The runtime reads what is left every 2 seconds, so its list stays current; on macOS and Linux one read of the process table serves all the programs it follows.
  On macOS and Linux a process of the same id and exact start in the group in two reads in a row proves that the group never emptied in between, so all of it is the program's; the first read needs a process that started before the program exited, and without one, or when that read fails, nothing is followed.
  The group is proven again before the SIGTERM and before the SIGKILL of a stop, also when a part's programs end; when two reads share no process, the runtime ends nothing, logs what it leaves and says so with `LeftProgramEnd.Lost`; a stop after that returns the ids of the processes it left.
  So a program that starts its successor and ends between two reads is left alone, while one whose parent stays is stopped; a group that holds only ended processes counts as ended.
  What survives such a stop stays followed, and the time the record was last seen isn't moved on for what is left.
  A program's job holds what the program starts even after the process that started it has exited, and nothing can leave it; only a pseudo-terminal's job lets what its program starts leave, as its bullet says.
  The runtime puts a program in its job as soon as Windows has started it, before it records the program; a process the program starts before then stays outside the job, and so does what that process starts, and the runtime finds them only through their parents, while those still run.
- **When:** a part's programs end when it deactivates or fails to activate and when the runtime stops; once the runtime begins to stop, or to prepare for an update, no part starts a program.
  A start already under way is checked again right before its program starts, and a lasting pseudo-terminal's once the terminal host is connected.
  When the runtime stops, each part's programs begin to end once it deactivates, without holding up the next part, so the programs of every part end together.
- **After a crash:** on Windows the system closes a crashed runtime's jobs, which ends every process in them, so only what a program started before it was put in its job, and what a pseudo-terminal's program started without its pseudo console, can outlive the runtime.
  On every platform, before any module activates, a starting runtime ends the recorded programs that are certainly its own, and logs what it leaves running.
  On Windows a program's record also says whether it was started in a pseudo-terminal, and, from the first time the runtime sees it running, which process hosts its console, by id and start.
  So the starting runtime ends a terminal's leftovers by the same rule as a terminal's stop: the console programs attached to that console or still starting are ended, and an app with a window of its own, a window that `start` opened and what they started stay open and aren't logged.
  When that host isn't known or has ended, or its process id belongs to another process by now, only what is still starting counts as the terminal's.
  What a program outside a terminal started is ended with it.
  A record that an earlier version wrote doesn't say which of the two it was, so what that program started is left running and logged.
  On macOS and Linux, once a program's process group has lost the program, as when the program ends on the hangup of its pseudo-terminal, the starting runtime takes a process left in that group as the program's only if it started at least 1 second, the start time's margin, before the earlier runtime last recorded the program running, which it does every 5 seconds.
  So a process that outlives the hangup, such as one started with `nohup` or a server that leaves the terminal, and that started within about 6 seconds before the earlier runtime ended abruptly, is left running and logged.
  That window stays, since taking such a process by the earlier runtime's end instead could end a process group whose id was reused after the program's group ended, which is worse than leaving one running.
  A runtime that ends abruptly before its thread wrote the latest records, because the disk hung or failed or in its last moments, leaves the next start less to go by.
  A program with no record yet is unknown to the next start and stays running, as does one the runtime couldn't end before it stopped.
  When the time it last recorded a program running is older, the window above begins at that time, and on Windows it then also holds for what the program started outside its job.
  On macOS and Windows, when the clock was set after that time, the next start leaves the recorded programs running and logs them.
  A record that should have been removed ends nothing, since the next start finds no process with its identity.
- **Reporting:** `desktop.programs` lists each module's running programs with the program's path, its process id and its start, and nothing else about it.
- **Pseudo-terminals:** a runtime part of a module that declares `pseudoTerminals` starts a program in a pseudo-terminal with `context.startPseudoTerminalAsync`, through the module's own node-pty, which the runtime doesn't ship.
  The runtime finds, records, ends, reports and cleans up after such a program as it does any other, with these differences.
  The program gets the request's environment whole, and the terminal is `xterm-256color`; a batch file that can't be traced is refused, because a pseudo-terminal's command line can't be escaped for `cmd.exe`.
  On Windows a request can give the command line after the program in place of the arguments, which node-pty passes as it is, so a module can give `cmd.exe /d /s /c "<command>"` a command with its own quotes and operators; a list of arguments would have each `"` written as `\"`, which `cmd.exe` doesn't read as an escape.
  The start refuses that command line on macOS and Linux, beside arguments, and for a batch file, traced or not; a batch file runs inside `cmd.exe`'s command line instead.
  Output that comes before the first listener is kept and handed to that listener in order, so a program that prints at once and exits loses nothing.
  `readForegroundProcessGroupAsync` tells which process group holds the terminal on macOS and Linux: the program's own process id while the program, such as a shell at its prompt, holds it, and a command's group while a command the shell started holds it, so a module can wait for a command to hold the terminal before it sends Ctrl+C.
  It reads `/proc/<pid>/stat`'s `tpgid` field on Linux, a file read, and runs `ps -o lstart=,tpgid= -p <pid>` on macOS, a process for each read with a 1-second limit; it answers null on Windows, which has no process groups, and once the program has exited, a zombie its parent hasn't reaped included, which its `stat` file or `ps -o stat=` shows.
  `readForegroundProcessAsync` reads the same group with its leader's program and command line and the terminal program's own, since a shell gives a command's group the terminal right after it forks, before the command's program starts, and a Ctrl+C sent to that copy of the shell can be lost: on Linux each one's `/proc/<pid>/exe` link, which the system resolves, and `/proc/<pid>/cmdline`, and on macOS the `comm` and the `args` that two more `ps` show for both.
  Its `isTerminalProgram` is true while the leader has the terminal's own program and command line, the program itself or its copy, and false for a command, a script run with the shell's own program included, so a module waits for it to be false before it sends Ctrl+C, for a bounded time only: a subshell or a part of a pipeline that runs shell code never starts another program, and a command run with exactly the terminal's own command line reads the same, so each reads true for its whole run, and once the bound passes the module sends Ctrl+C anyway.
  The leader's program and command line are null when the leader exited between the reads, and on Linux each is also null when the system won't let the module read it, as for `sudo`, or the leader has exited but isn't yet reaped; such a leader is never the terminal's program.
  On Windows, which has no process groups, `readForegroundProcessAsync` reads the program the terminal's shell runs from the shell's child processes: the first started child that runs in the terminal's own console, with its file's full path and its command line, and null while there is none.
  So it answers null at the prompt, and also while the shell runs a command of its own, such as `dir` or `Start-Sleep`, which starts no process.
  A program with a window or a console of its own doesn't count, since the shell doesn't wait for it, while one the shell left running in the same console, as `start /b` does, counts until it ends.
  A child with the shell's own file name and arguments is the shell started again, as Git's `bin\bash.exe` starts `usr\bin\bash.exe`, so the read goes on with that child's children, and then with the shell's next child.
  While Git Bash runs one of Git's own programs, such as `cat` or `vim`, the read answers null too: Bash starts it through a copy of itself that ends at once, so nothing ties the program to the shell any more; a Windows program Git Bash runs, such as Node.js, is read.
  The start times decide there too which processes are children, and only the shell and those children are opened, with the right to ask for their names and no more.
  A process id alone is never enough, since it can be reused before the program's exit is reported: the same read checks that the process is still the program, by its session being its own on Linux, as a pseudo-terminal's program leads its session, and by its start on macOS, whose `ps` shows no session, and answers null when it isn't.
  `readCommandPromptFolderAsync` tells the folder of the Command Prompt that waits for input on Windows, since Command Prompt itself reports none: it reads the `cmd.exe` process's own current folder, never printed text, through the same call and structure as a connected program's environment, a structure Windows doesn't document for this, so a read that fails or doesn't hold together answers null.
  It starts at the terminal's program and follows an only child that is a Command Prompt too; any other child, a window `start` opened included, makes the answer null until it ends.
  A process is a child only when it started after its parent, since Windows reuses process ids: the system's own list tells each start, so an older process, also one of the system's that can't be opened, isn't taken for a child of a shell that got its ended parent's id.
  Only the processes in that chain are opened; `cmd.exe` counts only by its full path in Windows' `System32` or `SysWOW64`, and a process that can't be opened answers null.
  A Command Prompt that `start` opened in a window of its own makes the answer null too, since Windows starts that window's console host as its child.
  A batch file runs without a child, so a caller also checks that the line it reads starts with the folder and `>`; a batch file that prints just that and waits for a line can't be told from the prompt.
  The folder can be on a network drive, so `WindowsDriveReader.readTarget` tells what a drive's name stands for without opening it.
  On Windows the start waits until the pseudo console has started the program, because node-pty knows its process id only then.
  There the program must be a console program: a windowed one, such as Electron run as Node, never attaches to the pseudo console.
  The pseudo console asks for the terminal's attributes as it starts, and holds the program's output for about 3 seconds unless the module's terminal answers, as a terminal emulator does.
  Ending it first resumes its output; then on macOS and Linux its process group gets SIGHUP, as when a terminal closes, and on Windows its pseudo console closes; whatever still runs after the grace period is killed, and on macOS and Linux a zombie left behind, whose parent hasn't reaped it, counts as ended: a group that holds only zombies ends the wait after the kill, and a zombie isn't reported as still running.
  On macOS and Linux a program still running a third of the way into the grace period, 1 second of the 3, gets SIGHUP once more, to its own process alone, since a shell can lose a hangup that comes after a command and before its next prompt and then wait at the prompt; at its prompt it takes the second one and ends as on any hangup.
  The rest of its group isn't hung up again, so a process still ending on the first hangup, such as an editor saving its work, isn't cut short.
  On macOS and Linux it then hangs up the jobs in process groups of their own, as a shell's background jobs are, that the program started or that share its controlling terminal, when they still run: a shell can lose its hangup before it passes it on.
  The runtime lists those groups before the hangup and signals only a group in which a listed process still runs with the same start, so a reused id is never signalled; a job that ignores the hangup, as `nohup` makes it, keeps running.
  It lists them without starting a program, from `/proc` on Linux and through its POSIX addon on macOS.
  A job that leaves the terminal's session, as `setsid` makes it, is found only while the program is its parent: once that parent has exited, nothing the platform shows ties the job to the terminal, so it keeps running.
  On Windows the program's job holds only the program: what the program starts leaves the job at once, so an app launched from the terminal, such as an editor that `code .` opens, outlives the terminal, the runtime's stop and a crash, as it does on macOS and Linux and from Windows' own terminals.
  Closing the pseudo console still ends the console programs attached to it, as a hangup does, and the runtime ends the terminal's program and the console programs it finds through them that are attached to that console or still starting.
  A program that is still starting as the pseudo console closes can miss that end, and the nested shell that started it has ended by then, so nothing in the list ties it to the terminal.
  So before the close the runtime asks Windows which process hosts the shell's console, and after it, while that same process still runs, it also ends the programs whose console it hosts: they get the rest of the grace period first, and one is killed only when its start is still the listed one, so a reused process id is never killed.
  The console's host runs on while a program is still on its way to the console, so the stop also waits, within the same grace period, until the host has ended or two reads of the process list in a row show no program on the console and none on its way there: Windows names the program that started it as the console host of a program that is still starting, so one whose starter has ended counts as on its way.
  A program that let go of the console can keep the host running for as long as it runs itself, and the stop doesn't wait for that.
  node-pty reports the exit only once the output closes, which such a host never does, so once the shell has ended without a report and no program is left on the console, the runtime closes the output itself, as soon as it has been quiet for 1 second and isn't paused, so nothing the shell wrote is lost; node-pty then reports the exit with the shell's code.
  An app with a window of its own that isn't attached to the terminal's console keeps running, with what it started, also when it was opened straight from the terminal's program, and the stop doesn't wait for it.
  A windowed app can attach itself to that console, as an Electron app does when it's started by its program file, unless `ELECTRON_NO_ATTACH_CONSOLE` is set; closing the pseudo console then ends it like a console program.
  Two facts from Windows tell it apart, never a name: which process hosts a program's console, and whether the program was built as a console or a windowed program.
  So a windowed app that stays off the console keeps running, and so does a console program in a window that `start` opened, one that let go of the console, and one started with a hidden window, as Node's `windowsHide` starts it, since that gives it a hidden console of its own.
  A console program that is still starting has no console yet: the stop waits for it within the same grace period, 3 seconds at most, and ends it when it still has none by then.
  Windows itself breaks off the start of a program when the shell that starts it ends at that moment, so a window that was only just opening can go with the terminal.
  When Windows doesn't tell how a program was built, as for one that has just ended, it counts as an app and keeps running, because ending an app can lose unsaved work.
  A shell that exits by itself isn't asked, since its console's host can't be told for certain any more.
  After a crash the system closes the program's own job, which ends the program, and the closing pseudo console ends the console programs attached to it; what the program started without the pseudo console, a windowed or detached app or a program given a hidden console of its own, as Node's `windowsHide` gives one, keeps running.
  `stopAsync` answers whether everything ended within the grace period, and `stopOutcome` then says how the stop ended, in one of three cases: `Ended`, `Forced` when something had to be killed and nothing the stop ends is left running, and `MayStillRun`.
  `MayStillRun` stands for a stop that failed, a process that still ran after the kill, and every case the runtime can't tell, as when another stop was already ending the terminal; what a stop leaves running on purpose, such as an app with a window of its own, doesn't count.
  A stop right after the program exited by itself doesn't wait for the runtime's check of what the program left, so `stopOutcome` is `MayStillRun` until that check has ended, and then tells what it found.
  Once the program exits, the runtime closes its pseudo console on Windows and stops node-pty's output worker.
  On Windows node-pty reports the exit when the program's output closes, and that close can come before node-pty has the program's exit code, so the exit it reports may have none.
  The runtime keeps a handle to the program's process with the program's job, until the job closes, so it then waits for that process to end, up to five seconds, and reads its exit code from Windows, as the signed number node-pty gives; `exited` resolves with that code.
  When the process still runs at that limit or Windows gives no code, `exited` resolves without a code and the runtime's diagnostics say why.
  On macOS, a program that exits before the first read can lose its output when the last descriptor on its side of the terminal closes.
  On that system node-pty closes the parent's descriptor before returning, so the program can already have finished when the caller gets the terminal.
  The runtime and the terminal host start `terminal-start` in the terminal and open a read-only descriptor on the program's side before letting the helper run the program.
  They keep the descriptor until the program reports its exit.
  The helper replaces itself with the program, keeping the same process id, working folder and terminal.
  If the parent disappears while the helper waits, the helper exits.
  If the wait reaches 500 ms, the helper runs the program anyway and the caller reports the timeout.
  If the helper is missing, fails its startup check or cannot be launched, the caller logs the failure and starts the program directly.
  If the library supplies no device name or the device cannot be opened, the terminal still runs without that protection.
  On macOS and Linux node-pty reports a program's exit only once the program's output closes, and that close may never come, as when the output was paused as the program ended, so the runtime also checks the program's process: every second while it runs, and every 50 ms while it is being ended.
  These checks stay timed: node-pty doesn't expose the exit its native side already has, and Node.js gives no exit event for a process it didn't start through `child_process`, nor a way to wait on one, so the process can only be asked again.
  Once the process is found gone, the runtime waits for node-pty's report: a second, then one more turn of the event loop, so a report node-pty queued while the loop was busy still arrives first.
  With no report by then and the output still open, the runtime closes node-pty's output reader, which is when node-pty reports an exit it already has, and waits as long again.
  Only once the output has closed with no report does `exited` resolve without a code or signal, and the runtime's diagnostics say so; an exit node-pty reports after that is dropped, and the program's record and its `desktop.programs` entry go as for any exit.
  An exit without a code counts as a failed one, so what the program's group still holds is ended at once.
  A process found running proves nothing, since its id may already be another's, so only a process found gone counts.
- **Lasting pseudo-terminals:** a start whose options give `lasting`, a `LastingPseudoTerminalOptions` with a key and the file URL of the module's node-pty entry, makes a pseudo-terminal that outlives the runtime.
  The terminal host holds it: a process of Desktop's own, the installed program run as Node, which the runtime starts detached on the first lasting start and which ends 30 seconds after it has neither a client nor a terminal.
  It listens as the runtime does, on loopback TCP on Windows and on `terminal-host.sock` in the discovery folder on macOS and Linux, and publishes its endpoint and a token of its own in `terminal-host.json` beside the runtime's, in the same folder that only the person's account can read; its log is `logs/terminal-host.log`.
  It takes a client only when the peer runs as the same account, and is a runtime of the same installed program, checked as the runtime checks a main process; another account is refused even with the token.
  A known limit: any process of the same account that runs the installed program with `ELECTRON_RUN_AS_NODE` set, as the runtime itself runs, passes that check, since it is the same program in the same mode; the terminal host so trusts the account, as the discovery folder's permissions already do.
  A host takes only a runtime of its own build, by version, protocol and fingerprint, so one that an earlier version left running, as after a crash and an update, is left alone with its shells, and new terminals use a separate host in a place of its own.
  A separate place has its own discovery file, socket and lock folder, named by a digest of the installation and the build, so each build of each copy of the app gets another one.
  On Linux the installation is named by the original AppImage path across changes to its mount folder.
  A runtime looks in its own separate place first, then in the one that earlier versions gave to a moved app, then in the first place, which every version knows, and starts a host there only when nothing runs in it.
  When a host refuses the runtime as a peer because its program is in another location, new terminals use the separate place too.
  Something that holds a place's lock without a record that can be read is looked at again for a second, since a host may be starting or ending; after that it counts as a host that can't be named, and is never replaced.
  A host's record names its place by the path of the socket that belongs to it, also on Windows, where the address is a port and tells no place.
  A host replaces only a record of its own place: on Windows by the place it names, elsewhere by its address, and in a separate place also by its program and build.
  A record in the first place that belongs to another place, or on Windows one of an earlier version, which names none, stays as it is once its process has ended, and a new host starts in the runtime's own place.
  Anything else with a record's name stays too, and no host starts there.
  Each host takes an exclusive lock in its own folder before listening, including on Windows where two listeners can get different ports.
  Hosts up to 0.0.99 hold no lock, so in the first place a running process with the record's ID counts as a host, unless it started more than 2 seconds after the record was written and is known to run another program, as when the system gave an ended host's ID away again.
  A process of the same program with that ID, or one whose start or program can't be read, counts as the host until it ends.
  A record only tells which place to use: every connection still has to pass the same peer, token and build checks.
  Before the first lock or record is read there, `terminal-host` in the data directory is made private like the discovery folder; when it can't be, only terminals don't open, and the rest of the app works.
  Each of these is told once per start, and a message goes away once it's no longer so: `desktop.olderTerminals` for terminals of another version of this installation, `desktop.otherTerminals` for those of a copy in another folder, and `desktop.terminalsUnavailable` when no terminal opens for about 10 seconds, the folder can't be kept private, or something else lies where a host's record or socket belongs.
  The last one waits until a window has read the notifications, so it comes as a new one, with its toast or system notification; the other two can stand among the notifications from the start.
  An update looks at every place first, as [BUILD.md](BUILD.md) says.
  If another installation owns the data directory and this one still has a live terminal host of this build there, the update stops and asks the person to close the other copy.
  The runtime reports the connected host's process ID while preparing the update.
  A module's lasting pseudo-terminals are keyed by the module and the key, 1 to 256 characters, so a second start with a key the module holds is refused with `PseudoTerminalKeyTakenException`.
  The terminal host doesn't load node-pty from the module's folder, which an update of the module replaces: it copies the package the URL lies in to `terminal-host/copies/<module>/<hash>` in the data directory, which all hosts share, named by a SHA-256 of the package's files, and loads the copy; a package that holds a symbolic link is refused, since the copy can't make links on every system, apart from `build/node_gyp_bins`, the folder of links node-gyp 9.1 and later leaves in a package it built from source, which the copy and the hash leave out; a copy is made under a name of its own and gets its final one only once it's whole, and a host uses it again, also after a restart, only after a full check against the package; one that differs stays as it is, unused, and a new one is made beside it.
  A host removes no copy, since it can't know which one another host still loads from.
  The program, its environment, size and command line are as for any pseudo-terminal; the start's `signal` doesn't apply, and `stopAsync` ends a lasting one.
  The terminal host keeps the latest 2 MiB of each terminal's output; once it has dropped earlier output, what it keeps starts at the next escape sequence or the next line, whichever comes first, so a replay never begins inside a character, a sequence or a line.
  `listLastingPseudoTerminalsAsync` lists the module's lasting pseudo-terminals, ended ones included until the module forgets them; `attachPseudoTerminalAsync` attaches to one by its key, as after a restart, and gives the kept output to write first, with `isTruncated` when earlier output was dropped, and the terminal's output then continues from right after it, each piece numbered so none is lost or repeated.
  A later attach takes the terminal over, and the earlier one's `detached` resolves, also when the later attach comes from another runtime, as two can be connected to the terminal host while one restarts: the terminal host tells the earlier runtime with `terminals.detached`.
  While nothing is attached, the program keeps running and its output is kept; on Windows the terminal host then answers the pseudo console's cursor-position and device-attribute queries, as a terminal would, so the program isn't held.
  `forgetPseudoTerminalAsync`, and `stopAsync` on a lasting pseudo-terminal, end its program, when it still runs, and drop it; a key the module doesn't hold rejects with `PseudoTerminalNotFoundException`.
  The terminal host ends that program as the runtime ends any pseudo-terminal's, by the same rules and within the same grace period, so a program the shell started that ignores the hangup doesn't outlive the terminal.
  When the shell has exited by itself, what it left on the terminal ends as after any pseudo-terminal's exit: at once after an exit with an error, and only when the terminal is forgotten or the app quits after a clean one.
  What had to be ended by force, and why an end failed, is in the terminal host's log.
  When stopping, the runtime waits for a lasting start to reach the host without waiting for the first output.
  A list of the module's terminals waits for earlier starts to finish copying the library and register the shells, so it includes a shell still waiting for output; attaching and forgetting wait for them too, so a key whose start is under way is found.
  If a terminal is forgotten before the shell reports its process ID, the host link reports `PseudoTerminalNotFoundException` and the module receives `ProcessStartFailedException`.
  The host releases the key and the library copy even if the shell sends no output or exit event, so it can stop once idle.
  A terminal that is being ended stays in the list, with its record's `isEnding` set, and its key stays taken until its end is known; a second forget of it waits for the same end.
  When forgetting or `stopAsync` can't end the program, its terminal stays held, no longer marked as ending, and the call is rejected.
  So a key that isn't in the list, or that rejects with `PseudoTerminalNotFoundException`, has no program that the terminal host still runs.
  When the runtime ends a module's terminals, one whose program couldn't be ended also stays held, the others still end, and the runtime's log names it.
  When the app quits or updates, the terminal host lets every terminal go and stops, and only its log tells of a program that couldn't be ended.
  Asked to end from outside, with SIGTERM, SIGINT or SIGHUP, as when the computer shuts down, it does the same, also while it still starts: it takes no new start, ends the programs it holds at once, waits up to a second for a start already under way, and then ends itself, since whoever sends that expects an end, and a program left without it could never be reached again.
  Windows has no such signals: ending the terminal host's process there closes its consoles, and Windows ends the programs in them.
  A start that finds a terminal host of this build that runs but can't be reached fails too and starts no other, since that would leave its terminals behind.
  The terminal host answers how the end went, so `stopOutcome` tells a forced end for a lasting pseudo-terminal too; it is `MayStillRun` when the call was rejected or the terminal host no longer held the terminal.
  Listing, attaching and forgetting never start a terminal host: with none running, a module holds none.
  While one runs that can't be reached, also because the account check refuses the connection, or when the connection is lost or no answer comes in time, they reject with `TerminalHostUnreachableException`, whose cause says why, since nothing is known about what it holds.
  The terminal host counts in its memory the runs of the runtime that have connected to it: each run names itself in its handshake with an id of its own, so it counts once, before it can call anything, and connecting again adds nothing.
  `readLastingPseudoTerminalHostAsync` gives a module that number and the host's id, a new one for each terminal host, or `null` while none runs, so a module can tell whether what it saved at its last end is still true: the same id and a number one higher mean that no other run was connected in between.
  Neither is written to disk, and both end with the terminal host.
  A key belongs to one terminal host, and after an update two can hold one with the same key.
  `readLastingPseudoTerminalsAsync` gives the module's list and the host's id in one answer, and whether another host may run that this runtime can't reach.
  Attaching and forgetting take that id: a host that has another one refuses before it does anything, with `PseudoTerminalHostChangedException`, and the module lists again.
  `stopAsync` on a lasting pseudo-terminal always names the host it was started or attached in.
  A lasting pseudo-terminal in the list that a module has nothing saved for isn't one the person closed, since another version may have started it, so a module doesn't end it for that.
  A published host that can't be reached counts as running while its folder is locked, so a process that only got its ID later doesn't count.
  A host of another build, and one that holds a folder without a record that names a running process, are never contacted: calls go on without them, and `mayOthersRun` in the module's list says that one may run.
  A module that names no host gets `TerminalHostUnreachableException` in place of "not found" while such a host may run, and the plain list rejects with it when no host of this build runs either, since the key may be held there.
  An attach that is refused leaves the module's earlier attachment to the key as it was, unless the key is gone.
  When the runtime stops, it lets go of its lasting pseudo-terminals and they keep running, except that quitting the whole app ends them all and stops the terminal host, unless the device setting `desktop.keepTerminalsOnQuit` keeps them, and an update always does, whatever the setting, since the terminal host runs the installed program.
  The app's own Quit, from its menu, its tray or its last window, and `noldova-desktop quit` both quit the whole app: the main process's stop request carries `quitsAll`, and the runtime ends the terminals at the stop that request starts; a main process that connects again before the runtime stops cancels it, so a later restart keeps them.
  The runtime also ends a module's lasting pseudo-terminals when it switches the module off, and as it starts, those of every module that isn't active, such as one that is off or no longer installed.

## State

SQLite holds every durable record.

- Noldova Desktop and each module that keeps records have their own database: Noldova Desktop's for its own facilities, never for a feature's data, and each module's at `modules/<id>/<id>.sqlite` in the data directory.
- Only a database's owner opens it, defines its schema and writes its rows, and no transaction spans two databases.
- Modules keep their durable data in the data directory, never in a project's folder.
  A working folder, where the person's files live, isn't module data; a folder for work outside any project lives in the data directory's `work/<id>`.
- Records name a place on disk by an identity their owner defines, mapped to a path on each device, so moving the data directory keeps them; a missing path is reported, never treated as empty.
- Leaving a module out of a build keeps its database and files; deleting them needs the person's own request.
- Migrations are ordered, explicit and transactional.
  Before changing a database, the runtime checks that its migration history is one it knows, and backs the database up to the data directory's `backups` folder.
  An online copy passes SQLite's full integrity check before the migration; a clone is checked after the start, so neither the migration nor the start waits for it.
  Right after an update, a migration that would need an online copy first compares the database with the copy the update made, byte by byte, and gives that copy a second name when nothing changed, so an update and its migration need the space of one copy.
  A process of its own compares them, since closing a file inside the runtime's process would drop SQLite's locks on it.
  The writer stays reserved from before the comparison until the migration writes, so nothing changes the database in between.
  Only 18 bytes of the file's header may differ, those SQLite writes anew in every copy, by its file format: the format's write and read versions (18 and 19), the file change counter (24 to 27), the schema cookie (40 to 43), the number the version is valid for (92 to 95) and the SQLite version that wrote last (96 to 99).
  The person sees the same start screen as for a copy, and quitting ends the comparison.
  Where the update's copy has no matching record, has another size or another byte, can't be read or can't get a second name, the migration makes its own copy.
  Once the copy has its second name, the migration uses it, and a failure to write its record anew only goes to the log, since the next removal of older backups writes that record.
  It reserves the SQLite writer before the copy, reads the committed data through a separate read-only connection and holds the writer through the first pending migration.
  With the writer reserved, for each migration, it reads the history again, since another opener of the same database may have committed meanwhile: it skips what is done, names the copy by the migration that is really next, makes none when nothing is left, and refuses a history it doesn't know.
  A migration first moves the write-ahead log into the database file and then, with the writer reserved, clones the file on macOS where the file system can, as APFS does, so the copy takes no time and no space until either file changes.
  The runtime's own addon clones with `clonefile`, which takes paths, so the copy never opens the database's file outside SQLite: on Linux and macOS, closing any descriptor of a file drops all of the process's locks on it, SQLite's included.
  Node.js's own copy opens the file, so Linux, where a clone needs it open too, keeps the online backup, as Windows does.
  The clone is made in a folder only the owner can open, `<name>.tmp-clone`, gets the owner-only mode there and only then gets its name in the `backups` folder, since a clone starts with the mode of the database, which keeps its own mode.
  The next start removes what an interrupted backup left, and only that: files with exactly the names the runtime gives its own backups, `<name>.tmp` with its `-journal`, `-wal` and `-shm`, and in `<name>.tmp-clone` the one file `<name>.tmp`, then that folder when nothing else is in it.
  A name whose date or time doesn't exist, such as February 30, isn't one of them.
  Every other file and folder in `backups` stays, and the removal follows no link.
  When another program, such as a virus scanner, holds `<name>.tmp` once the backup has its name, the runtime tries for two seconds to remove it, then says so in its log and goes on; the backup has its record, and the next start removes the file and writes the record anew, since removing a second name changes what the record compares.
  A copy that fails keeps its own error, whatever happens to its temporary files.
  Where the clone fails for any reason, or the log couldn't be emptied, a drive too full for it included, the migration copies the database with SQLite's online backup, as an update always does.
  A clone gets its name in `backups` with an empty `<name>-unchecked` file beside it and no record, so until it passes its check it never counts as the one to keep and every older backup stays.
  Once the runtime has started, and after a module is switched on, it runs the same full integrity check on each such clone, one at a time and the newest first, in a Node.js process of its own, since nothing can stop a check inside the runtime's process before it ends and a quit would wait for it.
  A clone that passes gets its record, loses the `-unchecked` file and only then lets the older backups go.
  The record is of exactly the file that was checked: when another file has taken its name meanwhile, neither result counts, the `-unchecked` file and every older backup stay, and the next start checks again.
  When its record can't be read, before or after it is written, the clone, the record and the `-unchecked` file stay as well, the log says why, and the next clone is checked.
  The end of a check, with its record and the removal of older backups, takes turns with switching modules on and off, since a migration needs the same guard of the `backups` folder.
  So does every other removal while the app runs: of a copy after its seven days, and of a daily backup that is unfinished or replaced.
  Only a clone with the name of a migration's backup waits for that check; `DatabaseBackup.createAsync` checks a clone with any other name before it publishes it.
  When the check finds damage, the database itself was damaged before the migration: the clone stays with a `<name>-unreported` file in place of `-unchecked`, the older backups stay too, the module keeps running, and nothing is restored by itself.
  The runtime then posts `desktop.databaseDamaged`, an error that says which database is damaged and where its last checked backup is, of a migration, an update or a day, and writes the same with SQLite's first findings to its log.
  Each start posts it again, without a new check, until the person has read, dismissed or cleared it in a window, since a runtime that only the command line uses stops with nobody having seen it; then `<name>-unreported` becomes `<name>-damaged`, and it isn't posted again.
  Until then no removal of older backups touches the clone or its `<name>-unreported` file, however many later backups passed their check, so the person always hears of it.
  Once it is `<name>-damaged`, a later backup that passes its check replaces it like any older backup.
  A runtime that stops ends the check at once, and the next start checks the clone from the beginning, as it does when the check couldn't read the clone or the clone changed meanwhile; the log says why.
  A clone that fails with an error other than a file system's refusal is also written to the runtime's log.
  The online backup reads through a connection of its own in one read transaction, so it copies the database as it was when the copy started: without it, SQLite starts over whenever another connection saves, and may never finish.
  It waits a second for another connection that locked the database against reading and then fails with `DatabaseBusyException`, since Node.js retries a locked database without end.
  Before every online backup, a migration's or an update's, the runtime checks the free space of the `backups` folder's drive: when it holds less than the database and its write-ahead log, plus a tenth, it copies nothing and fails with `BackupSpaceException`, whose message names the space needed and the space free, and leaves the database as it was; a migration then never runs, so the module fails to start until there is room, and an update stops before it installs.
  A migration that runs out of disk space is rolled back and fails with `MigrationSpaceException`, and the next start runs it again.
  The runtime closes the database before it measures the free space, since the failed migration's write-ahead log fills the drive until then.
  Its message asks for the same space as a copy needs, and at least 100 MB more than is free, since SQLite doesn't say how much was missing; when the next start has to copy the database again to the same drive, it asks for that copy's space too, even where that copy will be a clone and take none.
  SQLite sorts in the system's temporary folder while it builds an index, so when that folder is on another drive and the database's drive had at least 100 MB left, the message names the temporary folder's drive.
  A module's database that can't be opened at all because the disk is full fails with `DatabaseSpaceException`, which asks for the database and its write-ahead log, plus a tenth, and at least 100 MB more than is free.
  SQLite then says only that it can't open the file, and APFS still reports some free space, so the runtime makes the same trial write as the launcher does: the disk is full only when it is refused for want of space.
  These messages are the failed module's cause, so the person sees how much space to free and where; the migration's id goes to the log.
  Opening a database first removes the files a backup interrupted by a crash left there, unless a backup still running, in this or another process, holds the folder's guard.
  That removal is best effort: when the guard or a file can't be used, it leaves the files, writes what it left to the runtime's log, and the database opens.
  An unknown or newer schema is refused, never reset, and its module fails with its database untouched.
  Opening a database never waits for a flush to disk, so a busy disk can't hold the runtime's start: SQLite creates a new database without flushing (`synchronous` at OFF) and migrates an existing one flushing only at checkpoints (NORMAL).
  Once a database is open, every commit is flushed before it returns (FULL), unless its module saves in the background or the runtime's own thread writes it, both as below.
  A third exception is `runUnflushed`, for a record that only matters within the system's current boot: its commit doesn't wait for the disk (NORMAL), and the write-ahead log keeps it through a crash of the runtime, though not always through a crash or power loss of the system, after which the next start drops such records anyway.
  A module whose saves must not hold the runtime while the disk stalls calls `backgroundSaves.start()` on its database.
  A commit then only writes the log (NORMAL), and a thread of the runtime's, with its own connection, flushes it; one flush covers every save made before it.
  `savedAsync` resolves only after a flush that began after the save was written has succeeded; anything else, such as a thread that failed, rejects it.
  A change may be shown as saved, or start something outside the database, only after `savedAsync`; a power loss undoes a save that never waited for it, whole.
  It doesn't cover a `runUnflushed` made while no thread saves in the background, which asks for no flush at all.
  When the log reaches about 4 MB, that thread flushes it, moves it into the file, flushes the file and empties the log (a `TRUNCATE` checkpoint), then writes and flushes the new log's first record itself, since SQLite flushes a new log's header in the connection that writes first.
  `readyAsync` holds new saves back from before that copy until the new log has begun; the runtime keeps running meanwhile.
  That first record writes the file's `user_version` again with its own value, read inside the same write transaction, so a version another connection writes meanwhile is kept.
  It first moves what it can without waiting (a `PASSIVE` checkpoint): while another connection still reads what was there before the last changes, as a daily backup does for as long as it copies, the thread leaves the log as it is at once and tries again after a later save, so no save waits for that reader.
  When another connection writes, or reads the newest changes, for longer than a second just then, the thread leaves the log as it is too.
  When one takes the write lock of the emptied log before that first record, new saves wait until it lets go, as their own writes would, and the thread then writes the record.
  Four connections of the runtime's can be open to such a database at once: the module's own, this thread's, that of the thread that reads in the background, and, just after the opening, the one that flushes a new file or a log left behind; a backup or another program can add its own.
  When the thread fails, the waiting saves reject, the runtime logs why, and each later save waits for the disk itself until the next start; the first `savedAsync` after it empties the log with a `TRUNCATE` checkpoint, and rejects until one has succeeded.
  A close waits, without a limit, for the step the thread is at, since the thread must not write once the close has returned and another process may own the database, and then flushes the log itself; when that flush fails, the waiting saves reject and the runtime logs it.
  When a disk holds that step for good, the app ends the runtime's process after its stop limit, which ends the thread and frees the database together.
  A module runs a query that would hold the runtime for long with its database's `readAllAsync`.
  A second thread of the runtime's then runs it with a connection of its own that is opened read-only, so a statement that writes fails.
  Each database has at most one such thread, which starts with the first read and is kept; the reads wait in the runtime and go to it one at a time, so one whose signal aborts before its turn is never run.
  A read sees what was committed when it started; while it runs, the log can't be emptied, so the background saves leave the log as it is, and `reclaimSpaceAsync` waits for its end and empties the log before the next read starts.
  When the module deactivates, at quit, when it is turned off and before a restore, the runtime refuses the reads without an answer with `ReadNotFinishedException` and waits for the thread to end its query and close its connection before it closes the database; other modules run on meanwhile.
  Node.js can't interrupt a statement that runs, so a long query holds that close; the app's stop limit ends it with the process.
  When the thread fails, the read it ran is refused, and the next one starts a new thread.
  On macOS the thread that saves asks the drive to empty its cache, which SQLite doesn't do for a commit, so `savedAsync` takes longer there than a commit does otherwise.
  Every database opens with `secure_delete` on, so SQLite overwrites a row's bytes with zeros as it is deleted, and with incremental `auto_vacuum`, so the pages a delete frees can go back to the file system.
  SQLite also moves rows between pages as a table or an index grows, and doesn't clear the older copies, which `secure_delete` doesn't reach, so deleted text can stay readable in the unused space of pages, also after `reclaimSpaceAsync`.
  A file in another `auto_vacuum` mode, such as one an earlier version created, is converted once as it opens, after its migrations, with `VACUUM` outside any transaction, which rewrites the whole file, then a `TRUNCATE` checkpoint, so the log doesn't keep a copy of it; a file already in that mode opens without it.
  When the conversion fails, for example for want of disk space for its temporary copy or because another connection kept the file past the wait, the runtime writes why to its diagnostics and opens the file in its old mode, where `reclaimSpaceAsync` can't shrink it, and the next open tries again.
  A module's runtime part gives its database's freed pages back with `reclaimSpaceAsync`, which runs `PRAGMA incremental_vacuum` 1,024 pages at a time, each step read to its end, as many steps as the free pages need, yielding to the event loop between steps.
  It then writes the log back into the file with a `TRUNCATE` checkpoint, since in WAL mode the freed and zeroed pages are only in the log until then, so the file and its log shrink.
  When another connection keeps writing the database until the wait runs out, a step can't run, and when one keeps reading or writing it, the checkpoint can't finish; either way the call rejects with `DatabaseBusyException`, the space staying free in the file, or the zeroed pages in the log, until a later call succeeds.
  A module that promises a person that their deleted text is gone from the file, such as when they clear a history, calls `backgroundSaves.eraseDeletedAsync()` after the delete.
  It rewrites the whole file with `VACUUM`, then empties the log with a `TRUNCATE` checkpoint, and answers with what became of it; only `Erased` says that both hold the deleted text no more.
  When another connection still reads, so the log can't be emptied within a second, it answers `LogKept`, and when one writes for that long, `Busy`; the deleted rows are gone from the tables whatever it answers.
  The rewrite runs in a process of its own, which a thread watches, since Node.js can't interrupt a statement that runs: when the database closes while the file is being rewritten, the thread ends that process and the close waits for its end, not for the rewrite, and the file stays whole.
  A close after that, while the log is being emptied, empties the log itself, as every close does, and that can take about 6 seconds for 900 MB and 20 seconds for 12 GB.
  It isn't left to the next start, which would have to do the same before the module's first access to its database.
  When the runtime itself dies, that process ends itself.
  It writes its temporary copy, which holds the person's data, to the folder `<database>-rewrite` beside the database, which only the account can open on macOS and Linux, and not to the system's temporary folder.
  That folder goes away when the rewrite ends or the database closes, and after a crash the next opening of the database removes it.
  The rewrite needs free space of about twice what the database holds, for that copy and for the log, and starts only when the drive has it.
  When the drive runs full meanwhile, the thread that saves empties the log right after, so the space is free again.
  New saves wait in `readyAsync` until it has ended, about 2 to 7 seconds for 900 MB and minutes for 10 GB, while reads go on, so it isn't for every delete, nor for a database of many gigabytes while someone works.
  Calls made while one rewrite runs share one more after it.
  It covers the database's own file only: backups made earlier still hold the deleted text until they are removed.
  `VACUUM` may give new row numbers to a table without an `INTEGER PRIMARY KEY`, so a module that keeps such numbers elsewhere, as in a search index, rebuilds that afterwards.
  A statement on the runtime's own connection runs on its event loop, and while another connection writes to the same database it waits up to 30 seconds for it rather than failing.
  The shell database's changes are written off the event loop, by a thread of the runtime's with its own connection, so neither a slow disk nor another connection holds the runtime: settings, secrets, remembered permissions, recent commands, windows' bounds and layouts, and the programs' records.
  The runtime reads each of these tables once, as it starts, and answers reads from memory; a table it can't read then is logged and read again when it is asked for, so it fails only its own requests.
  What a person or a module chose to keep, a setting, a secret or a remembered permission, is flushed by its own commit (FULL, with the drive's own cache on macOS), and is answered as saved only after that; so are two windows' layouts that a moved tab changes, which `writeWindowLayouts` saves together or not at all, while any other window's state and a recent command are answered at once.
  A setting is in effect at once, before it is saved; one that can't be saved goes back to the last saved value, its listeners hear that value, the request fails as `Internal`, and the runtime logs it.
  Only a module's switch waits until it is saved ([MODULES.md](MODULES.md#lifecycle)), since a module that began to stop can't take that back.
  When a client asked for the change, the runtime also posts `desktop.settingNotSaved`, one error that names every such setting and goes away once a later change of each is saved.
  A secret reads as its last saved value until the new one is on the disk, and a save or removal that fails says so.
  Remembered permissions follow [PERMISSIONS.md](PERMISSIONS.md#remembered-answers).
  The thread writes a revoked or denied permission first, then the programs' records, then everything else in the order the runtime got it, so two changes of the same thing are saved in the order they were made.
  A change it can't save is rolled back whole and logged, with a window's state opening next time as it was last saved, and the thread goes on with the next one.
  A recent command it couldn't save is saved in its place with the next one of its device, and otherwise as the runtime stops.
  When a commit's own flush fails, SQLite rolls the change back but leaves it in the log, where a crash could bring it back at the next start; the next write replaces it there, so the runtime makes one by itself 5 seconds later when no other change comes first, and again until one succeeds.
  The other commits don't wait for the disk (NORMAL), except the first one after the log started over, for which SQLite flushes the log's header while it holds the write lock; a disk that hangs just then holds the thread, not the event loop.
  A second thread flushes the log after window state or a recent command was written, one flush for every write before it, and not for the programs' records, which don't matter after a power loss.
  A power loss therefore undoes the window state and recent commands written since the last flush, usually that of the last moment, and leaves an earlier one whole.
  It can't damage the database: each commit in the log has a checksum, SQLite flushes the log before it copies it into the file, and flushes the file before the log starts over.
  On the event loop, the runtime's own connection still opens and migrates the database, copies another instance's settings, reads the tables as it starts, and closes the database as it stops.
  After 250 writes to the shell database, about 1,000 pages, the second thread also copies the log into the file, with a `PASSIVE` checkpoint, which takes no write lock and waits for nobody; no other connection of the running runtime does it.
  When it couldn't copy the whole log, because of a reader or a write meanwhile, it tries again each second until it could.
  The log can't start over while another connection reads in an open transaction, such as a backup, so it grows by what is written meanwhile; a connection that is only open doesn't hold it back.
  When the second thread fails or can't start, also as the runtime stops, the runtime logs why, and until the next start its own connection copies the log again and window state reaches the disk with the next save of a setting or that copy.
  When the runtime stops, it ends the programs, tries the permission changes it still owes once more, and waits for them, for every other change and, last, for one more try at the records it still owes; a change other than a record that fails there, also one whose write began before the stop, is tried once more, and once that try fails too, the runtime gives up what is left, so the waits don't add up, except that revoked and denied permissions already waiting are still tried unless the one that failed was one of them.
  A change of a setting that a client sent before the stop is saved and answered before the runtime closes the connections, and the main process keeps its own open until the runtime has ended or the stop timeout has passed.
  The rule that a change that failed twice gives up what is left then holds from there on, and the permission changes it still owes are tried once more before those settings that wait.
  When the runtime keeps running for another client, the main process closes its connection once those changes are answered, or after 5 seconds.
  When the runtime stops while the person hasn't read `desktop.settingNotSaved`, as when such a change can't be saved as the app quits, it keeps the settings of that notification in `logs/unsaved-settings.json`, outside the database, which may be what failed.
  It writes that file last, once the database is closed, and only then, so a stop with nothing to tell writes none; it holds each setting's name, scope and device and a digest of its last saved value, never the value.
  The next start reads it once a window has read the notifications, so it holds up no start and the notification comes as a new one, with its toast or system notification; the tray's own read doesn't count.
  It removes the file, and only then posts the notification, so the person is told once.
  It leaves out a setting whose value is no longer the one it went back to, since it was changed meanwhile, and one the app no longer has.
  When the file can't be written either, for example on a full disk, only the log names the setting; one that can't be read or removed is logged and not told.
  Both threads then end, the second after a last flush, and the runtime's own connection closes last.
  A power loss while a database opens can roll back a migration, which the next start backs up for and applies again.
  A new database's file and log are flushed right after it opens, and the open doesn't wait for that flush: a thread of the runtime's runs a `FULL` checkpoint through its own connection, which flushes the log, moves it into the file and flushes the file.
  SQLite moves none of the log into the file while it creates the database, since it doesn't flush then, and a checkpoint that finds the whole log moved flushes nothing.
  A new database that closes before that flush, because its creation failed or before its first statement, is flushed by the close, which moves the log into the file.
  A close first ends the flush in the background: one that hasn't started never opens the file, and one that waits for another connection stops waiting, so once the close has returned, nothing of the runtime's uses the file or makes a log beside it, and its folder can be removed.
  A step that the disk is still busy with can't be interrupted, so the close waits up to 5 seconds for it and then goes on: the thread finishes on its own, or ends with the runtime and leaves the log for the next open.
  When another connection keeps that close from moving the whole log, the log stays beside the file, as it also does after a crash, and the next open flushes it, in the background or before its first statement.
  That statement doesn't wait for a connection that still holds the log off, and isn't refused: each later statement outside a transaction tries again until the flush is done, and until then a power loss can still damage a database whose creation was never flushed.
  The flush in the background of a log that was left is a `PASSIVE` checkpoint, which never waits for another connection and never holds a writer back.
  On macOS both checkpoints also empty the drive's own cache (`checkpoint_fullfsync`), which SQLite doesn't ask for by itself.
  Nothing in the runtime opens a database's file outside SQLite while one of its connections to it is open, not even to flush it: on Linux and macOS, closing any descriptor of a file drops all of the process's locks on it, SQLite's included, and another program that then closes the database can delete the log the runtime still writes to.
  If that flush hasn't ended, the new database's first statement or transaction runs the same checkpoint itself first, waiting up to 30 seconds for one that another connection runs, whichever of `run`, `read`, `readAll` and `transaction` it goes through, so no commit is on disk before the file it belongs to, even one through `read` such as `INSERT ... RETURNING`; only that first statement can wait, and a power loss before it can lose only the new database, which was empty.
  A missing or empty database file with no log beside it is created where it is.
  A file that holds only zero bytes, up to 64 KiB, as such a power loss can leave it, moves with its log to `<file>-unreadable-<timestamp>` beside it, and the database is created anew, unless SQLite reads it with its log as a database: then it opens with its data where it is.
  An empty or missing file with a log beside it moves aside with that log the same way, since SQLite would delete the log of an empty file.
  A damaged file that holds data stays an error.
- When SQLite fails to read or write a database's files, its "disk I/O error", the shell's and modules' databases, the ownership lock, the backup guard and the copy a migration's or an update's backup writes throw `DatabaseIoException`, which names the file and SQLite's extended code, such as 266 (`SQLITE_IOERR_READ`), so a failure names what failed.
  It keeps the SQLite error as its cause, with that error's `code`, `errcode` and `errstr`; every other SQLite failure is thrown as SQLite threw it, except damage in a module's database or in the backup guard.
- When SQLite finds a module's database damaged, its codes 11 (`SQLITE_CORRUPT`) and 26 (`SQLITE_NOTADB`) with their extended codes, the database throws `DatabaseDamagedException`, while it opens and on every later read, write and transaction.
  Its message is one sentence for the person, such as "Notes's database is damaged.", so a module can show it as it is; it keeps the same fields and SQLite's error as its cause.
  The background saves' thread and flushes report it the same way: a save the thread failed for is refused with a `SaveNotFlushedException` that has it as its cause.
  A module that can't start for it, from opening its database or from its activation, shows that sentence as its cause.
  The first time a module's database shows damage after the runtime started, the runtime posts `desktop.databaseDamaged`, also when the module can't start for it or catches the error itself, and writes the file, SQLite's text and the last checked backup to its log.
  When it can't look for that backup, it writes why, and the notice says nothing about one.
  The notice says whether a backup that passed its check is ready, never its path, and with one it has the button Open backups folder; when the person can restore that database, it has Restore the backup too.
  Later damage in the same database posts and writes nothing more until the runtime starts again.
  The shell's own database throws SQLite's error as it is.
  A damaged `.backup-guard` file isn't damage of a database: the guard throws a `RuntimeException` that names its file, with SQLite's error as its cause, so a module with a pending migration keeps its general cause.
- Installing an update first backs up the shell database and each module's database of every data directory the installation has used, verified, to the same `backups` folder, as `<owner>-before-update-<timestamp>.sqlite`, where the owner is `desktop` or the module's id.
  It reads each database read-only once its runtime has exited, so an update that changes no schema still leaves a copy to go back to.
  A module's database is the one its id names, so a folder in `modules` whose name is no module's id, such as `desktop`, is skipped and said so in the log.
  The update backup stays available independently of any later migration backup, also when both are two names of one file: removing one name leaves the other.
  If the drive cannot hold a migration copy that is needed, the migration stops before changing the schema.
  Before the first copy, the update adds up the space all databases of all these data directories need on each drive, and when one has too little, it copies nothing and says how much the drive needs and has.
- The runtime rotates migration and update backups separately for each database owner, so an update never pushes out the backup taken before a migration.
  Once a migration publishes a verified online copy, or a clone has passed its check, the runtime tries to remove only older attempts for that owner at the same migration position.
  If one migration commits and the next fails, a retry keeps the copy from before the first migration until the runtime trims backups after startup.
  A failed copy leaves the previous backup in place.
  The runtime also checks all backups after its modules have activated and it has published its discovery.
  It trims migration backups across positions only for the shell once it has started and for modules that activated successfully.
  A failed, disabled or absent module keeps its migration copies until it activates successfully, even when another module starts.
  The runtime trims update backups for every owner regardless of activation.
  While it holds the folder's guard alone, it removes eligible backups dated no later than that moment except the one to keep for each owner and kind.
  While a backup still holds the guard, it removes nothing and says so in the log.
  The one to keep is the backup this start made for that database when its record matches it, or else the newest whose record still matches its file, by the time and then the position in its name; without such a backup, nothing of that kind is removed.
  Each verified backup gets a `-record` file beside it with its file's file system id, size and modification and change times, so a backup changed, cut short or put in its place since then never counts as the one to keep.
  The record is written to a temporary file, `<name>-record.<uuid>.tmp`, flushed and only then put in its place in one step, never over another record.
  A crash or a power loss therefore leaves no record or a whole one, and a temporary file left behind goes with the other leftovers of an interrupted backup.
  A backup whose record is there but can't be read, as on a damaged drive, is never removed, and neither is one with a `-restored` or `-unreported` file, whatever its record says.
  It never counts as one that passed its check either, but it stops nothing: every other backup is listed, offered for a restore and followed by new ones as always, and the log names the backup and why its record can't be read.
  Each step that removes or changes a backup's files reads the record once and decides by that one reading, so a drive that fails only now and then can't make a record that is there look missing.
  When the `backups` folder itself can't be read, the notice about a damaged database and the state of the daily backup say so.
  When this start made none, a backup dated after the one to keep and without a matching record stays, and backups from before records existed go once a newer recorded one is kept.
  Only regular files count, so a folder or a link with a backup's name is never removed and never takes the place of a real backup.
  Backups dated ahead by a clock set wrong stay, except daily ones, which go once a later daily backup has passed its check.
  If an older backup is busy, removal retries up to 40 attempts, 50 ms apart.
  That removal is best effort: a backup's own file goes first and its `-wal`, `-shm`, `-journal`, `-record`, `-source`, `-unchecked`, `-unreported`, `-damaged`, `-days`, `-covered` and `-linked` files only after it, so a backup in use keeps every file and is tried again at a later start.
  A backup with a second name has an empty `-linked` file, since adding or removing a name changes the file's change time: the removal of older backups writes such a backup's record anew when its id, size and modification time still match, and removes the `-linked` file once one name is left.
  Such side files whose backup is gone are removed at a later start, and publishing a backup first removes any its name's earlier backup left.
- The copy made before a migration goes once the app has started well with the changed database on seven different days after the day of the copy, and the current database then passes a full check.
  A process of its own makes that check while the app runs, one at a time with those of the clones, and the copy goes only right after it passes.
  A check that finds damage keeps the copy, tells the person as any damage does, and starts the days again, so the copy stays until a later check passes.
  A check that can't run or doesn't finish keeps the copy and the days, and the next good start tries again.
  The check reads the database in one transaction, so its write-ahead log can't start over meanwhile and may grow.
  The copy an update made isn't part of this: it stays until the next update's copy replaces it.
  A start counts for the shell's database once the runtime has published its discovery, and for a module's once the module has also opened its database and activated.
  Days are counted by start, so two starts on one day count once, and an app left running for weeks counts only the days it started and keeps its copy longer.
  They are dates in UTC, not the time that has passed: a clock set a month ahead adds one day.
  The runtime lists them in a `<name>-days` file beside the copy, one date a line; a list it can't read counts as empty.
  Each start takes the lists away before it opens any database and writes them back once it has counted, so a start that fails or never gets that far leaves none, and the days count again from there.
  They also count again when the module fails to start or to turn on, when its database shows damage, and when a check finds it or a clone of it damaged.
  While a module is off, blocked, unavailable or no longer in the build, its database isn't opened, so its copy and its list stay as they are; so they do while a clone of its database waits for its check.
  While a clone of its database is marked `-unreported` or `-damaged`, nothing is counted and every copy of it stays.
  Another migration before the seven days are over makes a copy with a count of its own, and the older copy goes as described above.
  Only a regular file with exactly the name of a migration's backup and a record that matches it goes, with its side files and while the runtime holds the folder's guard alone; a copy that has another name in the file system stays, unless that is the update's copy with a `-linked` file, which then stays alone and gets its record anew.
  The runtime looks at that before the full check too, so a copy that couldn't go, such as one whose data directory was moved to another computer, starts no check.
  The runtime's log then names the copy, its size and the number of days; when the copy can't be removed, the next good start tries again.
  A failure, even in releasing the guard, is written to the log and never fails the start.
- A module can ask for a daily backup of its database, which the runtime makes while the module leaves it on, as `<owner>-daily-<number>-<timestamp>.sqlite` in the `backups` folder.
  The number is one higher than the highest in the folder, and says which backup is the newest, whatever the clock did.
  It is made soon after a start, or while the app runs, once no daily backup that passed its check is less than 24 hours from now by the computer's clock, so a clock set back or ahead makes at most one too many; the runtime looks every 15 minutes.
  It is always SQLite's online copy, never a clone, since a copy that shares its blocks with the database is lost with them.
  The copy reads in one transaction, so it holds the database as it was when the copy began while the app goes on writing, and the write-ahead log grows meanwhile.
  While it's written, the copy goes to the drive about every 32 MB, so that it doesn't fill the drive's queue and the longest wait of the app's own reads and saves behind it is shorter.
  At its end the copy is flushed to the drive, and then the full integrity check runs on it, in a process of its own and one at a time with the other checks.
  Only a copy that passes, and that nothing changed since the check began, gets its name and its record; both are flushed before any other daily backup goes.
  A daily backup never pushes out a migration's or an update's copy, nor they a daily one, and the seven days above never remove it.
  A module can have each new daily backup compared with the older ones, for a loss SQLite's check doesn't see: its script runs in a process of its own on both files, and what it writes goes to the module, which brings the missing data back into the running database.
  A new backup is protected when the module gives a script, or when any daily backup of the module in the folder is protected already, so protection never ends by itself.
  The name of one that isn't protected says so, as `<owner>-daily-<number>-unprotected-<timestamp>.sqlite`; so does a name without a number, as the versions wrote it that compared nothing, and it counts as older than every numbered one; every other name counts as protected, also one that can't be understood.
  As long as every daily backup of a module is unprotected and it gives no script, each new one simply replaces the older ones, while a newer one that couldn't be read stays until the next: nothing is promised about data that such a module's database lost.
  Otherwise the runtime judges every daily backup anew before the new copy gets its name, and notes nothing about the result: each older one passes the full check itself and is then compared with the copy.
  Then it decides one at a time, the oldest first, against those that still stay: a backup isn't needed when each piece the copy lacks of it is in another protected one that stays, so of equal ones the newest stays.
  A backup that couldn't be read or compared stays, and never counts as having a piece.
  Before any goes, the backups that stay in its place are flushed; it goes only when it, the newest backup and those still are the files that were checked, by device, inode, size and times, and when no restore protects it.
  A try that fails because the drive is full or the new copy fails its check judges nothing and lets nothing go.
  A crash at any moment leaves too many files, never too few; the next run removes an unfinished copy whose name is exactly one the runtime gives.
  The missing pieces go to the module after each daily backup, and what it answers decides nothing: only the next day's comparison does.
  A new copy is published only when at most three others are needed, because each is a full copy of the database on the person's drive.
  That is never a reason to delete one: when more are needed, the new copy is thrown away, all of them stay, and the module can read since when, also after the folder was moved to another drive or computer, where no record fits its file any more; the next day tries again, or sooner once the person let one go or removed it.
  So a protected module that stops giving a script has no new daily backup after three more days.
  A minute after a start, or later once nothing runs, the runtime reads the daily backups the same way when there is more than one, compared with the newest healthy one, so the module can read which are kept.
  A healthy one whose record matches goes before a newer one without such a record, so the last daily backup a restore can offer never goes for one it can't.
  Only where none has one, as after the folder was moved, is the newest healthy one enough; right before a daily backup whose record matches goes, the one that replaces it must have a matching record too, or it stays until the next time.
  It reads one file at a time, stops when the app quits, and begins again after a daily backup that has become due, which waits for no more than the file being read; until it's done, nothing can be let go.
  Judging, publishing, deleting and letting go take turns, so no two of them see each other's half-done work.
  When the person lets one go, the runtime reads and compares it again: it goes only when its content and its loss, the set of its missing pieces whatever their order, are exactly what the person was shown.
  A `-let-go` file beside it, with digests of both and never the values, finishes that after a crash, and means nothing for any other content or loss.
  A backup a restore protects stays then, and is no longer shown.
  Each try to delete a backup first looks whether a restore protects it, and a restore looks that the backup is still there once it protects it.
  Before the copy, the drive needs room for the database and its log plus a tenth and 100 MB, on every system; between its steps, for what is left to copy plus 100 MB.
  When there is less, the copy stops, the older backup stays, the module can read why, and the next try comes an hour later, as after any other failure.
  A quit, or turning it off, stops the copy or its check at once and leaves nothing behind.
  A copy that fails its check is removed, the older one stays, `desktop.databaseDamaged` is posted, and there is no other try until the next start.
  While a module's daily backup is on, the copy made before a migration goes only once a daily backup made after it has passed its check; while it is off, the seven days alone decide.
  A daily backup that passes leaves an empty `<name>-covered` file beside each such copy that was there when it began, so a clock set back or ahead can't change which one came first.
  While the runtime stops, no such copy goes; the next good start decides again.
- A person can restore a damaged module's newest checked backup, of any kind, when the module's part sets `settlesRestore`; only a window can ask for it, with `desktop.restoreDatabase`, never another module, the command line or an agent's tool.
  While something runs, the request fails with `Conflict` and lists it, until a request names all of it as what the person agreed to stop.
  Each piece of work has an id, and the agreement holds for those ids only: work that began later is asked about again, even with the same description.
  The runtime looks once more in the moment it publishes the request, and nothing begins between that and its stop, so nobody's work ends unasked.
  It first puts the backup's `<name>-restored` file on the disk, so nothing removes the backup from then on.
  The runtime then writes the request beside the database, as `<module>.sqlite-restore`, and stops; the main process starts it again.
  - Before the module opens its database, that start copies the backup beside the database, notes in the copy when the backup was made, checks the copy in full in a process of its own and flushes it to the disk.
    Only then does it move the damaged database with its logs to the folder `<module>.sqlite-damaged-<timestamp>`, which it never removes, and give the copy the database's name.
    The restore leaves the backup where it is, and its `<name>-restored` file keeps it, whether or not its record can be read, until the app has started well with the restored database on seven other days, counted as above.
    Those days count from the moment the restore ended, which that file keeps, and none counts until 24 hours have passed since then.
    After that it goes as any other of its kind does, since a daily backup that passed its check later holds everything it had.
  - The request says how far the restore is, and each state is flushed to the disk before anything depends on it:

    | State | What is where | The way on |
    |---|---|---|
    | `Asked` | The database and its side files are in place. | Protect the backup, make and check the copy, `<module>.sqlite-restoring-<timestamp>`, then record the old files and the copy as `Moving`; when that fails, leave the database as it is. |
    | `Moving` | Each old file is in place or in the damaged folder; the copy is ready or already has the database's name. | Move the old files to the folder and give the copy the name; when that fails, `Returning`. |
    | `Returning` | Each old file is in place or in the folder. | Remove the copy and move the old files back. |

  - A database and its `-wal`, `-shm` and `-journal` files are one set.
    From `Moving` on, the request holds the inode, size and time of the last change of every file of the old set and of the copy, and only a file with all three counts as that file.
    Every other file in the database's place, at the copy's name or in the damaged folder goes with the others beside it to a folder of its own, `<module>.sqlite-found-<timestamp>`, so files of two databases are never put together.
    That holds for an empty file at the copy's name too: when the app ended right after it created its copy and before the request named it, the next start can't prove the file its own and keeps it there.
    The person is told of every such folder that holds a file.
    The request names that folder and those files before the first of them moves, so a start after a cut-off finishes the move.
    The person is told where they are with `desktop.databaseNotRestored`, before the request goes.
  - A move gives the file a second name with a hard link, which fails when something has that name already, flushes the folder and then removes the first name.
    Every try checks first that both names still belong to that file, and a move goes only where no file of another set is.
    A folder that someone deleted meanwhile is made again.
  - The request goes only once exactly the restored set, or exactly the old one, was seen in the database's place; until then nothing opens the module's database.
    The runtime looks right before each try to remove the request, and once more after it went, and writes it again when anything else is there by then.
    When a file that belongs to a set in a found folder is still at its old place, the module stays closed too, and the next start brings the set together.
    When an old file can't be found any more on the way back, the old files stay in the damaged folder and the next start tries the restore again.
  - A start that was cut off at any step goes on from the state it finds.
    The copy is written through a handle that is first proven to belong to the file the restore created.
    The request holds the copy's size and time before its check, so a copy that changed during the check isn't used and is kept in a folder of its own.
    A start checks the copy it finds in full again first: that it is its own and unchanged, its migrations and its content.
    A new request while a restore is in `Moving` or `Returning` changes nothing: the next start finishes the one under way.
    A new request in `Asked` keeps the earlier one's timestamp and what it knows of its copy and of the files it moved.
  - A request that can't be read keeps the module closed, and nothing is moved or removed.
    A new one takes its place, except while a side file is there without its database, since the rest of its set is then in a folder beside it.
  - A module whose part doesn't set `settlesRestore` stays closed, and says so, while a restore waits or a restored database isn't settled.
  - A restore that fails, for too little space, a damaged backup, a file another program holds or any other reason, puts everything back, posts `desktop.databaseNotRestored` with the reason and lets the module open the database it had.
  - The restored database's `restoredFrom` says when its backup was made until the module calls `settleRestored()`, in the same transaction as its own changes for a restore.
- Related writes and their change records commit together in one database.

| State | Owner |
|---|---|
| Keys, settings and their values per scope, each device's recent commands, and remembered permission answers | Noldova Desktop, in its database. |
| Modules' secrets, per device, module and name | Noldova Desktop, in its database, encrypted by the main process, as [Secrets](#secrets) says. |
| Layout and window bounds, per device and window | Noldova Desktop, in its database, written through the runtime. |
| A window part's view state, drafts and anything else a module keeps | The module, in its database or its folder. |
| The device's last appearance, its one-time hints and its tray and update settings | The main process, in the device folder. |
| Caches | Their owner; bounded, and never the source of truth. |
| Credentials an external tool manages | That tool, reached only through its supported interfaces. |

- A long collection, such as thousands of messages, stays in its owner's database and reaches the window by range, through the kit's virtual list.
- The runtime and the main process each keep a log in the data directory's `logs` folder, timestamped, redacted and limited in size, with the previous run's beside it.
  Lines go to the file without waiting for the disk, in the order they were written; the lines that wait meanwhile are written together, and when the file fills it becomes the previous file between two lines, so none is lost.
  A line that must land before the process ends is written at once, after the lines still waiting: the runtime's own lines, such as an uncaught exception's, and, as the main process quits or exits, every line still waiting for its log; a write already under way gets up to 2 seconds to land first, so the order holds; it has landed once its text is in the file, so a line another main process adds to the log meanwhile doesn't end the wait early.
  A batch opens its file without waiting and is then written in one request, which goes on while the process waits for it; a batch whose file is still opening when a line must land is written at once with it instead.
  When the file is removed while a batch is being written, that whole batch goes with the removed file, and the lines after it create the file again.
  Closing the runtime's log waits for every line.
  The running runtime's own standard error, its start log or `runtime.errors.log`, is neither timestamped nor redacted, since the runtime writes it without its log, such as when its log can't be written or when Node ends it; it holds what the runtime and its modules' runtime parts write to standard error.
  In the main process and in the runtime, a write to standard output or standard error that fails, as when the terminal or the script that started the app has ended, is no uncaught error, and nothing more is written to that output; the log goes on.
  What is kept of it, `runtime.previous.errors.log`, is redacted as the log is, so only the running runtime's own file is raw.
  It is limited like the log: every 5 seconds and once more as the runtime stops, a standard error over 1 MiB has its last 1 MiB written, redacted, to `runtime.previous.errors.log` and is emptied, so it passes 1 MiB only by what is written in 5 seconds, and what is written while it is emptied can be lost.
  The check runs on the runtime's event loop, so a runtime part that writes in a synchronous loop isn't cut back until the loop ends.
  `runtime.previous.errors.log` holds only the latest cut, so a second cut in one run replaces the first.
  A start log whose launcher never reached its runtime, such as when the launcher itself ended, is removed when the next runtime starts.
  Redacting shows the home folder as `~`, even written with doubled backslashes, percent-encoded or with its Windows short name, and replaces the person's user name, email addresses, the account in an address and opaque values such as tokens with `[redacted]`.
  The user name goes wherever it stands as a word, even where it is also an ordinary word, since privacy comes before the log's reading, and without a Windows profile folder's suffix, such as `.CORP`; a user name shorter than three characters or a generic one, such as `runner`, stays, since ordinary text could hold it.
  Only names the app writes itself keep it, each where it stands as a whole word: the product's name, in the runtime's and the main process's logs, the kept standard error, the launcher's exit reason and copied details, and the company's package scopes, `@noldova-com` and `@noldova`, wherever they stand, as in a kept stack.
  A long value written as words that each start with a capital, such as the class name `WindowPartActivationFailedException`, is not opaque and stays.
  So does the name of a backup, such as `notes-before-migration-2-20261001T080910Z.sqlite`, so the log can say which one it means.
  On an account named after one of the product's words, those keep the word as written, while that word elsewhere, a longer name holding the product's name, such as `Acme2` beside `Acme`, and a path under the home folder still go.
  An account named exactly as the product keeps its name wherever the product's own spelling stands, since the two can't be told apart there.
  Modules log through Noldova Desktop under their id, without secrets and without personal or project data they don't need.
- `NOLDOVA_DESKTOP_LOG_LEVEL=debug` in the environment an app starts with turns on its startup timings, which are off by default: the main process and the runtime each write to their log when their startup reaches each step, in milliseconds since that process started and since the step before, and the window's page sends its own steps, in milliseconds since the page started, which the main process writes to its log.
  The main process takes the variable out of its own environment before it starts anything, and passes it on only to the runtime it starts and to itself when it starts itself apart from a terminal; the runtime takes it out of its own environment in turn.
  So the shells, terminals, tools and programs the app and its modules start never inherit it, and a Noldova app started from inside one of them doesn't write its timings unless its own environment asks.
  The main process writes at most 200 of the window's steps in a run and takes them only from the window's own page.
- The data directory's `staged` folder holds the files the main process stages for file grants, each named by its grant; the runtime clears it when it starts.

## File grants

A module's runtime part reads a file the person picked, dropped or pasted in its window only by redeeming a grant the main process issued for it, as [WINDOW.md](WINDOW.md#the-boundary) says for the window's side.

- The main process issues each grant with `desktop.grantFile`, for one module, its own connection and one page of one window, with the file's real path, its name, media type and size, and its identity: its device, file number, size and modification time.
  The main process never grants a path that names another computer or a device, picked or dropped, nor a link or a real path that leads to one, and refuses such a path before any file system call and such a link before it follows it, as [PERMISSIONS.md](PERMISSIONS.md#file-grants) says.
  The runtime takes grants only from the main process's own requests, never a page's it forwards, and refuses a grant it already holds and one more for a window that holds 256 live grants and shares, the most it may, with `Conflict`; an older grant never ends to make room.
- A grant lives 10 minutes, or the shorter lifetime the window part asked for, timed by a monotonic clock so a wall clock set back doesn't keep it, and ends when its lifetime runs out, when its window part discards it, through `desktop.discardFileGrants` from that page, when the next page names itself or its page's renderer goes away, through `desktop.endFileGrants`, when its window closes, its connection ends or the runtime stops.
- A runtime part redeems a grant with its context's `files.redeemAsync(grant, request)`, at once in the request that brings it, and copies the file into its own store if it keeps it.
  Each grant is redeemed once, and only by its module, in a request from its connection, window and page, so a grant of a page that has ended is refused even when the main process's notice comes later; anything else is `NotFound`, the same for a grant that never was.
- The runtime then checks that the path is still a regular file, never a folder, a FIFO, a socket or a device, opens it read-only and compares the open file's identity with the grant's; a file that changed or was replaced is refused, with `Conflict`, and so is one that can't be read, with its reason.
  On Linux and macOS the open doesn't follow a link and doesn't wait, so a FIFO can't hang it.
  Before it opens the file, it refuses the app's own databases, with `InvalidParams`, since closing one in the runtime's process would drop SQLite's locks on it, as [ARCHITECTURE.md](ARCHITECTURE.md#files-the-runtime-opens) says.
  Those are the ownership database, Noldova Desktop's, every `.sqlite` file directly in a module's folder and the guard in the `backups` folder, with the files SQLite keeps beside them, found by device and file number, so another name for one is refused too.
  Windows has neither flag, so there the open follows a link, and the identity comparison, its device and file index above all, is what refuses a file swapped since the check.
- The part gets the file's name, media type, size and an open handle, and closes it when it has read the file.
  A file the part never closes keeps its handle until the runtime stops, and its staged copy until the next start empties the `staged` folder.
- A pasted file without a path is staged by the main process as a new file named by its grant in the `staged` folder, at most 64 MiB in one paste and 256 MiB staged in all, counted one call at a time so calls at once can't pass it; its copy is deleted when its grant ends unredeemed, when the part closes the redeemed file, and when the runtime starts.
- A runtime part shares one of its own files with its window part's page through its context's `files.shareAsync(file, request, options)`, inside the handler of the window part's request, and answers the share's grant, which the window part turns into an address on the main process's own scheme, as [WINDOW.md](WINDOW.md#the-main-process) says.
  The runtime resolves the file's real path, following any link, and shares only a regular file whose real path is inside the module's own data folder or work folder, never a folder, a FIFO, a socket or a device, nor a file a link leads out to; it records the file's identity and draws a random 128-bit grant.
  A request that doesn't come from a window's page is refused with `Unauthorized`, a file outside those folders or not a regular file with `InvalidParams`, and one that can't be read with `NotFound` and its reason.
- A share is held in the grants' table, for the request's connection, window, page and module, with the media type the part gives, and counts with the grants against the window's 256.
  It lives 10 minutes, or the shorter lifetime the part gives, and ends as a grant does, when its window part discards it or is withdrawn, its page or window ends, its connection ends or the runtime stops; resolving it doesn't end it, so the page can load the file again.
- The main process resolves a share for each request on its scheme with `desktop.resolveFileShare`, from its own requests only, never a page's it forwards, and only on the connection the share was made on; anything else, including a grant to redeem, is `NotFound`, and a runtime part can't redeem a share.
  The main process sends `desktop.endFileGrants` each time a window's next page names itself, since it doesn't know which pages hold shares.
- On Linux and macOS the main process opens a shared file without following a link and without waiting.
  Windows has neither flag, so there the open follows a link, and the comparison of the open file's identity with the share's, its device and file index above all, is what refuses a file swapped since it was shared.
- [PERMISSIONS.md](PERMISSIONS.md#file-grants) says what the grants and shares don't guard.

## Secrets

A module keeps its tokens, keys and passwords in this machine's secret store, as [ARCHITECTURE.md](ARCHITECTURE.md#secrets) says, and [MODULES.md](MODULES.md#secrets) says what its parts may do.

- The runtime keeps each value in Noldova Desktop's database, in the `secrets` table, keyed by the device, the module and the name, as the Base64 of the ciphertext the main process made with Electron's `safeStorage`; it never writes a value itself.
- A window and the command line save, remove and check a value with Noldova Desktop's methods `desktop.saveSecret`, which takes a `SecretValue`, `desktop.removeSecret` and `desktop.secretStatus`, which take a `SecretReference`; no method reads a value.
  A runtime part saves, reads, removes and checks its own module's values in its process, through its context's `secrets`.
- The runtime asks the main process through `desktop.secretCommand`, each command a `SecretCommand` with a call number:
  - `Device`, the device's identity, which only the main process knows; the runtime asks on its first secret call while the main process is connected, until it has an answer, and keeps that answer while it runs;
  - `Encrypt`, with a value of 1 to 16,384 characters, whose ciphertext the runtime stores;
  - `Decrypt`, with a stored ciphertext of at most 131,072 characters, whose value the runtime hands to the runtime part that asked.

  The main process answers each with a `SecretAnswered` of the same call, holding either the answer or a failure, `NoDevice`, `Unprotected` or `Undecryptable`.
  Removing and checking need only the database and the device's identity.
- The runtime applies the saves and removes of one name in the order they were asked: a save still waiting for its ciphertext holds back a later save or remove of that name, so a remove is never undone by a save asked before it.
  Only the newest of the saves that wait is written: one that a later save or remove of its name overtakes isn't, and ends as the later one does.
- The main process uses `safeStorage`'s asynchronous calls, so a keyring that asks the person first doesn't hold up the app.
  They open what an earlier version saved with the synchronous ones, and an earlier version opens what they save.
- Before each value, the main process encrypts a short text of its own, and it encrypts or decrypts the value only when that worked; otherwise it answers `Unprotected`, and nothing is written or read.
  On Linux, that short text must also not start with `v10`: when the keyring doesn't answer, `safeStorage` uses a fixed key instead, which is the same on every machine and protects nothing, and still says that encryption is available.
  The name of the storage backend doesn't decide whether a value is protected: `safeStorage` guesses it from the desktop's name, so it says `basic_text` on a desktop it doesn't know, also where a keyring runs and its key is used.
- On Windows, `safeStorage` makes its key as the app first starts and writes it to the profile's `Local State` only about 10 seconds later, or at a normal quit.
  Until then a crash would lose the key, and with it what it encrypted, so the main process answers a save only once that file holds a key.
  A save in the first seconds of the very first start therefore takes that long; every later start has the key already.
  When the key isn't there after 30 seconds, the save fails as `Unprotected`, and the log says why.
  The main process can only see that the file holds a key, not that it is the one in use: when Windows can no longer open an old key there, `safeStorage` replaces it, and a crash in the seconds before the new key is written loses what was saved in them.
- A save or a read waits until the keyring has answered, however long the person takes, such as to type the keyring's password; the app's start doesn't wait for it, since the runtime activates its modules before the main process connects.
  A window's or the command line's request to save or remove a secret still ends after 10 minutes, like any request, or when it is cancelled, as by closing its window; the save or remove is then never done, so what the window or the command line said stays true, and an earlier save that waits is written instead.
  Meanwhile the window, the settings and every other call go on, and a quit, an update or a closed window doesn't wait: once the main process or the runtime ends, what still waits fails as `NotConnected`, and what was saved before stays.
  The main process sends an answer only over the connection that asked, so one that comes late never reaches a runtime that has started since.
  A web view and the quit wait 5 seconds at most, as [WEB-VIEWS.md](WEB-VIEWS.md) says.
  `safeStorage` asks the keyring once in each start of the app, so one that refused is asked again at the next start.
  A ciphertext it can't decrypt, such as one from before the keyring was reset, is `Undecryptable`, and the module saves the value again.
- Every refusal is `Unavailable`, and its `details` are `{ "reason": <SecretFailureReason> }`, the reason in parentheses below, which `SecretFailures.reasonOf` reads:
  - while no main process has connected since the runtime started, every call, saying to open the app, since the runtime doesn't know the device (`NotConnected`);
  - once the main process has gone, a save or a read still waiting, and later saves and reads until it connects again (`NotConnected`); removing and checking go on when the runtime already has the identity, and fail otherwise (`NotConnected`);
  - when the main process has no device identity, every call (`NoDevice`);
  - when the system has no keyring that protects a value, a save, saying that nothing was saved and what helps on that system, and a read, naming the secret it didn't read (`Unprotected`);
  - when the keyring can't decrypt a value, a read (`Undecryptable`).
- A command the main process can't read is logged without its value and left unanswered.
  A value never appears in the log, a failure's message, a notification or settings, and a model that refuses a value leaves it out of its message.

## The system's trash

A runtime part moves its module's own files to the system's trash through its context's `trash`, as [MODULES.md](MODULES.md#the-systems-trash) says.

- The runtime takes a folder and a name, and refuses with `InvalidParams` a name that isn't a single name, a folder that is itself a link or no folder, and one whose real path is outside the module's own data folder and work folder; a folder that isn't there is `NotFound`.
  A single name isn't empty, `.` or `..` and holds no slash or null character, and on Windows no backslash or colon and no dot or space at its end.
- It asks the main process through `desktop.trashCommand`, a `TrashCommand` with a call number, the folder's real path and the name, since only the main process reaches the system's trash.
- The main process checks both again just before it moves anything: the name as above, and that the folder is an absolute path, on Windows on a drive, whose real path is still the same and which is still a folder, so a folder swapped for a link since the runtime's check is refused.
  It reads the item without following a link, an `.asar` archive as the file it is, and gives its path to Electron's `shell.trashItem`.
- On Windows it first checks that the drive's Recycle Bin keeps the item, since Windows deletes a file for good, without an error, when the bin doesn't take it.
  The item is refused when:
  - it is a file that wouldn't leave a tenth of the bin free, whose size is the one in the person's settings, or 5% of the drive while the bin has no setting yet;
  - the bin is set to delete files at once, or a policy sets its size or turns it off;
  - it lies on a volume mounted in a folder, or on a drive that isn't fixed and has no bin setting;
  - one of these can't be read.

  Windows itself refuses a folder larger than the bin.
  The bin's settings are read first, and the folder and the item last, right before the move.
  What stays is that moment: a file that grows past the free tenth in it, or a bin the person makes smaller or turns off after its settings were read, isn't noticed, and Windows may then delete the item for good.
  So a module moves only what nothing writes to any more.
- It answers with a `TrashAnswered` of the same call, holding no failure when the item moved, or:
  - `Missing`, when the item or its folder isn't there, which the part gets as `NotFound`;
  - `Unsafe`, when a check fails, which the part gets as `InvalidParams`;
  - `Refused`, when the item can't be read or the system doesn't take it, which the part gets as `Unavailable`; the main process logs the reason or the system's error code, never the item's path, and deletes nothing instead.
- While no main process is connected, a call fails as `Unavailable`, saying to open the app.
  When the main process goes while a call waits, the call fails as `Unavailable` too, and the item may have moved, so a part looks at the folder again.
- Only the runtime that asked gets the answer: when another has started since, the answer isn't sent to it.
- A command the main process can't read is logged and left unanswered.

## Work and quitting

- A runtime part reports the work it has in progress through its context, and ends it when the work is done; stopping the work aborts it.
- The runtime lists the work with `desktop.work` and announces each change with an event of the same name.
  Once a module names the kind of its work, the answer also holds `counts`, how many pieces of each kind run, and once something waits for the person, `waiting`, its titles and commands; a reader of neither works as before.
- A runtime part reports what waits for the person through its context's `reportWaiting` and takes it back by disposing the handle; what still waits goes when the part deactivates.
  Its command is the module's own or a dependency's, and what waits doesn't keep the runtime from stopping while idle.
- A runtime part offers entries for the menus where the system starts the app, the tray's, the macOS Dock's and the jump list on Windows, through its context's `setLauncherEntries`; the list replaces the one it set before, and its entries go when the part deactivates.
  An entry's name is the module's own, such as `terminal.zsh`, and no two in a list are the same; its command is the module's own or a dependency's; its image is a whole PNG of 16×16 pixels and at most 16,384 bytes, as a `data:` URL, with one header, the right checksum in each chunk, image data in chunks that follow each other and an empty end chunk; and it has at most 65,536 characters as JSON, its command's arguments included, so that a full list fits in one message.
  Its icon file, for the jump list, is the full path of an `.ico` file, which Windows reads itself, so the module gives the file's unpacked copy, as [MODULES.md](MODULES.md#files-other-programs-read) says.
  A list with an entry that breaks one of these is refused, and the one before stays.
  The image's pixels aren't decoded, so a module gives one that opens; a row whose image doesn't open has no usable icon.
  The runtime keeps a copy of each entry, so changing a command's arguments later changes no entry until the module sets its list again.
  The runtime lists the first ten entries of all modules, in the modules' order and then in each list's, with `desktop.launcherEntries`, and announces each change with an event of the same name; entries don't keep the runtime from stopping while idle.
- A runtime part asks to keep the computer awake through its context's `keepAwake`, with a reason, and ends the ask by disposing it; asks still open end when the part deactivates.
  The runtime lists the open asks' reasons with `desktop.awake` and announces each change with an event of the same name; an ask is not work, so it never holds a quit or a stop.
  The main process holds Electron's `powerSaveBlocker` with `prevent-app-suspension` while any ask is open, reading the asks when it connects to a runtime and following each change, and stops it the moment the last ask ends, the runtime disconnects or the app quits.
  The block keeps the computer from sleeping while idle only: the display may still turn off, and closing a laptop's lid still sleeps it.
- Before an app quits, restarts for an update or stops for a newer build while work is in progress, it asks the person whether to wait for the work or stop it, and never interrupts work without that choice.
  A newer build that waits for an older runtime's work asks it again every 2 seconds to stop if idle: a runtime sends events only to clients of its own build, and an older build already installed can't be changed to send its work to a newer one, so there is no event to wait for.
- Quitting first has every window save, as [WINDOW.md](WINDOW.md#closing-and-quitting) says, then asks the runtime to stop only if idle and only while no other client uses it.
  When the runtime doesn't answer that within 2 seconds, the person is told and can quit now, as [WINDOW.md](WINDOW.md#closing-and-quitting) says: the main process then ends the runtime and the processes it started without asking it, so its work stops without cleaning up, even when another client uses it.
- The runtime stops on SIGINT, SIGTERM and SIGHUP.

## The command line

- The command line runs on the app's own program in Node mode, so it is always the same build as a runtime it starts.
- It starts a runtime for a command that needs one, unless asked not to; reporting the runtime's state and printing the help never start one.
- It refuses another build's runtime and names it, unless asked to take over, and then takes over only an older build's idle runtime.
- `status` reports the runtime's build, its data directory, each module's state, the work in progress and the main window; `status --json` writes them as `{ build, dataDirectory, modules, work, window }`, where `modules` holds each module's `id`, `state` and, when it has one, `cause`, `work` the work's descriptions, and `window` the main window's `{ title, isVisible }`, or null while no main process has reported one.
- It quits the app through the runtime with `desktop.quit`, and never starts a runtime to do so.
- Each call it makes to a runtime ends when the runtime doesn't answer in time, and the command then fails as `Unavailable` with "The runtime did not answer <method> in time.".
  Its own quick calls, those `status` and `commands` make and the module lookup before a module command or after `run` names an absent command, wait 30 seconds each, and that lookup after `run` no longer than its `--timeout`; Ctrl+C ends it too.
  `run`, `quit` and a module command's own calls wait the runtime client's default of 600 seconds, since they may wait on long work or on the person, such as a close check while quitting, and `--timeout` sets their limit instead; the client gives each call 5 seconds more for its answer to arrive.
- While its installation's launch barrier holds, or a runtime refuses it because an update is under way, it starts no runtime and waits up to 30 seconds for the barrier to go.
  It watches the installation's folder from before its first try and tries again as soon as that folder changes, since the barrier going and a runtime's update ending both change it.
  On macOS it starts no watch and compares the folder's entries every 100 ms instead.
  It also tries again every second, since a barrier whose holder has gone changes no file; a folder that can't be watched, or a watch that fails, is written to its errors once, and the wait then rests on that second alone.
