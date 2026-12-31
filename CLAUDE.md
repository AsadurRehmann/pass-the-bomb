# Pass the Bomb

A live party game for a university class. One link opens a home screen: host a game or join one. Players scan a QR code on the projector, enter a nickname and join a room. One phone holds the bomb. The holder finishes a tiny funny task, then picks who gets the bomb next. A hidden fuse explodes at a random time and whoever is holding is out. Last player wins.

Target: 40 players in one room, on their own phones, on campus Wi-Fi or mobile data.

Items marked **(default)** were chosen while writing this file, not specified by the owner. Change them freely, and update this file when you do.

## Scope

Version 1 is only what is described here, including the sound, the host stats panel and the death certificates the owner asked for later. No accounts, no chat, no extra features: no leaderboards, power-ups, avatars, settings pages, analytics, or tasks beyond the eight below. If something seems missing, ask before adding it.

## Game rules

1. The host opens a room, either from a big screen with no seat or as one of the players ("I'm playing too"). The lobby shows a QR code, a short room code and the join link, with buttons to copy both.
2. Players join with a nickname. Joining closes when the host starts the game.
3. Each round, a random living player gets the bomb and a fuse of random length is set.
4. The holder does one random task (3 to 5 seconds), then picks a living, connected player. Passing does **not** reset the fuse.
5. When the fuse ends, the holder is out, but never before their fair chance is over (see "A fair chance").
6. After a short pause for the explosion, the next round starts. The last living player wins.
7. If the holder disconnects or holds too long, the bomb moves to a random living, connected player. In overtime, holding too long explodes it instead.
8. Eliminated players spectate on their own screens.
9. If the big screen is gone for 60 seconds during a game, the game stops with no winner. A refresh or a short drop changes nothing. When a player hosts, someone stands in for them instead, and the game goes on.
10. When a player hosts, they can press "Play again" after a win: same room, everyone still connected.

Starting values **(default)**, kept together in one constants file:

| Constant | Value | Reason |
| --- | --- | --- |
| Fuse | 10 to 20 s | 40 players means 39 rounds. With overtime a round takes 30 to 47 s, so a full game with 40 is 24 to 30 minutes. |
| Window | 7 s, ink trap 6.5 s, Terms and balloon 7.5 s | Task and choice together, from when the task appears. Fits a slow player without a slip. Measured with pretend people, not yet with real ones. |
| Shortest window | 5 s, Terms, balloon and popups 5.5 s | Overtime shrinks the window to this. Fits an ordinary player without a slip. Never below 4 s. |
| Overtime throws | 5 | Then the bomb sticks to whoever has it. |
| Show limit | 3 s | How long a slow or silent phone may take to show the task. |
| Throw grace | 0.5 s | For a throw that was in time but still on its way. |
| Explosion pause | 3 s | Long enough for the room to react. |
| Nickname | 1 to 12 characters | Must be readable on the projector with 40 players. |

A player who is disconnected cannot be targeted. They can reconnect to the same seat, but if they are still gone when the round ends, they are out **(default)**. Without this the game could never finish.

If the fuse fires while the holder is the only player still connected, the holder wins **(default)**. Otherwise one of the last two could win by switching their phone off.

### A fair chance

Nobody explodes before a realistic chance to do the task and throw. The server decides all of it.

- The holder's phone sends `shown` once the task is really drawn. The window counts from then. Without it, from the show limit. It is accepted once, from the current holder only, and never after the show limit, so it can only bring the end closer.
- If the fuse ends inside the window, overtime starts: the bomb explodes when the window ends, unless it is thrown first.
- Every catch in overtime, thrown or forced, gets a shorter window. The fifth holder is **stuck**: no task, no throw, and leaving does not help.
- The hold limit is show limit + window + grace, so it can never cut a window short.
- `windowMs`, `shownAt`, `overtime` and `blastAt` are as secret as the fuse. Snapshots only say `stuck`, and a death certificate may mention overtime once the round is over.

## Tasks

Eight, each a file in `web/src/tasks`, listed in `tasks/index.ts`. The words on screen are the whole instruction, so keep them to one short command.

| Task | On screen | What happens |
| --- | --- | --- |
| Runaway button | Catch the button | It dodges twice with a taunt, then tires out, so it is always catchable |
| Ink trap (Stroop) | Tap the ink colour | Two words, two answers each. The buttons swap places once |
| Small print (Terms) | Find the tiny "I agree" | One big fake "I agree to explode" comes first. The real one looks tiny, but its touch area is 44 px |
| Balloon | Fill the outline | Hold to blow, let go when full. Letting go early costs nothing |
| Don't touch | Don't touch | Three tempting popups. Any tap loses |
| Cut a wire | Don't cut red | Three wires, two in the named colour. Cut the other one, twice |
| Feeding time | Feed it the fish | Drag the right food into its mouth, two courses |
| Swat the fly | Swat the fly | Two slaps, then press Pass. Pressing Pass with the fly on it loses |

- Every task shares one small interface (`tools.ts`): `seed`, `tries` and `end` in, `onDone` and `onWrong` out. `Run.tsx` runs any of them, in the game and on the practice page: the stamp, the bomb's reaction, the shake and the fresh start.
- A wrong move shakes the screen and restarts the task while the fuse keeps burning. It never eliminates a player by itself. The second try is shorter.
- **Fair to thumbs:** taps in the first 0.25 seconds are ignored, near misses count, and grabbing where something was 0.45 seconds ago is not a mistake.
- **Colour:** red is striped, yellow dotted, black solid and white plain, always with the name next to it.
- The server deals them (`giveBomb`): never the same one twice in a row, for the room or for the player.
- The phone says when the task is done (`solved`), but that only changes the death certificate, so the server still trusts the phone.
- Tasks must work with one thumb on a 360 px wide phone, with a keyboard, and with animations off.
- `#practice` lets anyone try any task, without a room or a server.
- `node time-tasks.mjs` in `design/` plays every task with pretend people and prints the times against the windows. Rerun it after changing a task. `node shoot-tasks.mjs` takes the pictures.

## Screens

**Home:** two big buttons, "Host a game" and "Join a game". A join link or the QR code skips it. Hosting asks "How are you hosting?": "I'm playing too" or "Big screen only".

**No big screen:** when a player hosts, every player's own screen shows who threw to whom, explosions, who is out and the winner, and plays the boom. Hosting and joining must work on any device, so on-screen words never assume a phone or a projector.

**Projector (host):** lobby with QR, live circle of players, bomb flying between them, explosion, winner.

**Practice:** every task with your best time, from a small link on the home screen.

**Player:** join (with clear messages for a wrong code, a full room and a started game), waiting, holding the bomb with a task, choose target, eliminated, spectating.

Both views also need a visible reconnecting state. The projector must stay readable from the back row with 40 names in the circle.

## Stack

- Frontend: Preact through its React layer (import from `react` as usual), TypeScript (strict), Vite. One app with a host route and a player route.
- Backend: AWS CDK in TypeScript, region `ap-south-1`. API Gateway WebSocket, Lambda, DynamoDB, SQS delayed messages, S3, and CloudFront once the account is verified.
- Tests: Vitest **(default)**.

Layout **(default)**, one npm package:

```
shared/   WebSocket message types and constants, used by web and server
          changes.ts    works out what changed, and puts it back together
server/   game.ts       the rules, pure functions, no I/O
          service.ts    connects the rules to a store, timers and sockets through interfaces
          ws-server.ts  local stand-in for AWS: memory, setTimeout, ws
          bots.ts       pretend players, ordinary WebSocket clients
          aws/          Lambda handlers, the DynamoDB store and the site server
          simulate.ts   plays a whole game with bots against any server
web/      The app. src/link.ts keeps the connection, src/net.ts the seat. Addresses are in src/route.ts: / is home, #host the projector,
          #new asks how to host, #play hosts from a player's seat, #join asks for a code, #practice tries the tasks, #KTMW is a phone joining room KTMW
design/   the original mock screens and the screenshot scripts
infra/    app.ts (the CDK stack) and run.ts (deploy and destroy)
```

| Command | Does |
| --- | --- |
| `npm run dev` | Game server and web app. Prints the addresses to open |
| `npm run bots -- KTMW 12` | Adds 12 bots to a room (the dev lobby also has a button) |
| `npm test` | All tests, including 40 bots playing a full game |
| `npm run build` | Type check and build the web app |
| `npm run aws:preview` | Writes the CloudFormation template to `cdk.out/` without touching AWS |
| `npm run aws:deploy` | Builds and deploys everything |
| `npm run aws:destroy` | Deletes everything the deploy made |
| `npm run simulate -- wss://HOST/ws 40` | A full game with 40 bots, about 28 minutes, with a report |

Node runs the server's TypeScript directly, so imports need the `.ts` ending and types that vanish (no enums).

### On AWS

- **The site:** AWS will not let this account use CloudFront until Support verifies it. Until then an HTTP API and a small Lambda (`server/aws/site.ts`) serve the files from the private bucket, and the build is given the game server's address.
- Once verified, `npm run aws:deploy -- --cdn` switches to CloudFront, which also passes `/ws` to API Gateway. The link and QR code change then.
- We do not use `cdk bootstrap`: it would leave an admin role in the account. The stack deploys with your own login, and `run.ts` makes one private bucket for the Lambda code.
- Each Lambda has its own role, limited to this table, this queue, its own log and this API. Never attach AWS managed policies.
- Limits: 100 messages per second (burst 200) from phones and 2,000 for the whole API. The second one also counts what the server sends, and one pass is 41 messages. Also a request ceiling on DynamoDB.
- Lobby changes are gathered for 250 ms before everyone is told, because 40 people joining at once would otherwise be about 900 messages (902 counted in a test).
- Limits for the site: 200 requests per second (burst 500) and at most 150 Lambda runs at once, so page loads can never starve the game.
- A throttled message is lost, so clients repeat a request after 3 seconds without an answer. Every request must stay safe to repeat.

Prefer platform features over new dependencies.

### Slow networks

Most of any wait is distance: a round trip to Mumbai is about 170 ms from the owner's connection, and the server adds about 25 ms to a pass. So save round trips and bytes before server time.

- **Downloads:** a phone needs about 70 KB, tasks included. The projector (`Host.tsx`) and the lobby with its QR code are separate files, loaded only by whoever hosts. Check the sizes `npm run build` prints before adding a dependency.
- **Compression:** the deploy makes a `.br` next to every script, style and page. The site Lambda only passes them on.
- **Caching:** everything except the page is cached for a year. Files in `web/public` have no hash in their name, so a changed font needs a new name.
- **Fonts:** `web/public/fonts` holds Archivo cut down to weights 700 to 900 and widths 62% to 88%, with rare letters in a second file. The complete font is in `design/fonts`. Any other weight or width needs a new cut.
- **Waking up:** a phone pings as soon as it connects, so the Lambdas are awake before a nickname is typed. No paid always-on capacity.
- **Weak connection:** the tag shows after two answers in a row over 0.9 seconds, or one over 2 seconds. One slow answer may only be a cold start.

## Server rules (do not break these)

**The server owns all game state.** Clients send intents (`join`, `start`, `pass`) and render what the server sends. A client never decides who holds the bomb, who is out or who won. Validate every incoming message.

**Only the creator is host.** Creating a room returns a random secret, and only that secret gives host access. The code, the link and `#host` never do: without the right secret, `#host` opens a new room.
- A host who plays is an ordinary player whose seat created the room (`creatorId`). Their seat's secret is what makes them host, and nobody may take their name while they are away.
- If a playing host is away for 10 seconds, the longest-waiting connected player stands in (`standInId`) and can start games. The creator gets the controls back on return. With a playing host, rounds never need them. A big screen that stays away for 60 seconds ends its game (`hostGoneAt`).
- The projector's secret is kept per tab, with a shared copy for when the tab is closed, so a refresh keeps the host and a second room elsewhere cannot swap it.
- Never store a seat before the secret has been checked. Messages overlap, and for a moment a wrong secret used to be able to start the game.
- `start` and `pass` also check that the sender's connection holds that seat right now.

**The fuse is secret.** Never send its length, deadline or any hint to a client, including the projector. Do not log it in the browser or fake a countdown.

**One room, one DynamoDB item (default).** It contains `phase`, `roundId`, `passSeq`, `holderId`, `version` and a map of players. Forty players fit easily, and every rule can then be enforced by one atomic conditional write. A separate item maps `connectionId` to room and player. Use TTL to clean up.

**Only the current holder can pass.** `game.ts` checks the rule, then `saveRoom` writes only if `version` is unchanged since the read. After losing that race the rule runs again on the new room, so a stale pass is refused. In DynamoDB, `saveRoom` must be one conditional write on `version`. A pass requires all of:
- `phase` is live
- `holderId` is the sender, identified from the connection and never from the message body
- `roundId` and `passSeq` match the message
- the target is alive, connected and not the sender
- the bomb is not stuck

It sets the new holder and increments `passSeq` and `version`. A refused pass just sends that player the current state. Never read, check in code, then write unconditionally.

**Stale timers are ignored.** SQS messages carry identifiers, and the handler applies them with a conditional write:
- Fuse: `{ roomId, roundId }` acts only if that round is still live and not yet in overtime. It explodes whoever the room item says is holding, or starts overtime if their window is still open.
- Blast: `{ roomId, roundId, passSeq }` explodes only in overtime, if that exact hold is current and its window has ended.
- Hold limit: `{ roomId, roundId, passSeq }` moves the bomb only if that exact hold is still current. In overtime it explodes instead.
- Next round: `{ roomId, roundId }` starts a round only if that round has just exploded.
- Big screen: `{ roomId, goneAt }` ends the game only if the screen has been away since exactly then.

A failed condition here is normal. Treat it as success so SQS does not retry.

**SQS details**
- Use a standard queue. FIFO queues do not support a delay per message.
- Delivery can be late or duplicated, so handlers must be idempotent.
- Use batch size 1 and no batching window, so timers fire promptly.
- **A timer can still go missing**, and a round without a fuse would never end. So the room also stores when it is due (`dueAt`, secret, never in a snapshot), and every keepalive runs `catchUp`, which does whatever is more than 1 second overdue.
- **Our timers are a loop on purpose:** fuse, next round, fuse. Lambda stops such a chain after about 16 runs. That blocked the fuse of round 9 and froze a 40-bot game, with no error in our logs, only the `RecursiveInvocationsDropped` metric. We first blamed late delivery by AWS, which was wrong.
- So `OnTimer`, and only that function, has `recursiveLoop: ALLOW`. Our own limits replace that protection: an old timer changes nothing and sends nothing, every game stops at `MAX_TIMERS` (1,000, a full game uses up to about 480 in a model), at most 20 `OnTimer` runs at once, messages expire after 5 minutes, and an alarm emails when there are over 1,000 runs in 5 minutes. Keep all of these if you touch the timers.
- The alarm address is `ALARM_EMAIL` in `.env`, which git ignores. Deploying without it removes the email.
- Expect zero dropped runs and zero "A timer was lost" lines in the log of a full game. `catchUp` is only the backup. The projector pings every 2 seconds during a game (phones every 10. Without a big screen, a playing host pings every 2 seconds and the others every 5), so a late fuse goes off within about 3 seconds.
- Queue the timer *before* the state write that makes it valid. An orphan message is harmless, but a live round without a fuse is stuck forever.

**Actions**
- Every action is safe to repeat. A pass is named by its `roundId` and `passSeq`, a join by a random `key`: the same key gets the same seat, so it is as secret as the seat's own secret and never leaves the server.
- The phone shows an action at once ("Throwing…") and repeats it every 3 seconds, also on a new connection, until the server answers. A pass that does not count gets `refused`, and the phone says so.
- `roomId` in a message only says where to look, which saves a database read. Who is asking always comes from the connection in the room item. A ping without `roomId` reads nothing.

**Connections**
- `$disconnect` is best effort and can be late or missing. The hold limit is the real safety net.
- A `410 Gone` when sending means that player is disconnected. Handle it the same way as `$disconnect`.
- An old connection closing must not disconnect a player who has already reconnected on a new one. Compare `connectionId`.
- Phones lock and Wi-Fi drops. The client reconnects with backoff and reclaims its seat using a random secret kept in browser storage. The host reclaims its room the same way.
- When the screen or the network comes back, the phone asks for everything again (`sync`) and opens a new connection if nothing arrives within 1.5 seconds.
- API Gateway closes idle connections after 10 minutes, so send a small keepalive.

**Broadcasts**
- Write state first, then broadcast. Send to all connections in parallel, and never let one dead phone block the rest.
- During a game, send only what changed (`change`, about 170 bytes instead of 4 KB). Each change names the version it builds on. A phone keeps early ones, and asks for everything if a gap stays open for 0.4 seconds.
- In the lobby, and to anyone who joins, returns or asks, send the full public snapshot with `version`. Clients drop anything older than what they have, because arrival order is not guaranteed.
- That public version is `told`, not the room's own `version`. `shown` and `solved` do not raise it, because a gap would tell everyone that something secret happened.
- The new holder and the thrower are told first. All 41 messages share one HTTP/2 connection.
- Never include secrets, connection IDs or fuse data in a snapshot or a change.

**Before class:** check the account's Lambda concurrency quota in `ap-south-1`. New accounts can have a very low limit, and 40 people scan the QR code at once.

## Design

**The bar: it must not look like a generic AI-generated app.** If a screen could belong to any other product after swapping the text, redo it.

### Direction (chosen by the owner)

A loud 1950s factory safety poster come to life. The visual reference is `design/`: static mock screens, all artwork, and screenshots in `design/shots/`. Port from there and do not reinvent it. Run `npm run shoot` in `design/` to redo the screenshots, and `npm run shoot:app` for every screen of the real app with a pretend server.

| Name | Hex | Use |
| --- | --- | --- |
| Paper cream | `#f3e6c8` | Paper ground, poster lettering |
| Ink black | `#16120e` | Outlines, offset shadows, players who are out |
| Signal red | `#d3261a` | Danger: the phone holding the bomb, the player being thrown to |
| Mustard | `#e9a91c` | Buttons, second ground colour |

- **Type:** Archivo only, self-hosted. Headlines at weight 900 and width 62%, uppercase. Everything else, including names, in sentence case at normal or slightly narrow width.
- **Shapes:** thick ink outlines, hard offset shadows with no blur, square corners, fine paper grain over everything.
- **Art:** all drawn by us as SVG and CSS in one file. No stock art, icon sets or image generators.
- **The bomb is a character** with five moods: smug, uneasy, worried, panicking, screaming. Mood follows **time since the round started, never time left**. The last mood must arrive before the shortest possible fuse ends, so it never means "about to blow". After it, six danger steps (`DANGER_STARTS_MS`) swell the bomb and turn the plate mustard, also counted only from the start of the round. On the projector the bomb keeps its size, or it covers names. Keep the fuse drawn at a constant length for the same reason.
- **At rest, the bomb stands just inside the plate next to the holder's ray**, so it never covers their name.
- **The sunburst is the circle of players.** Each player is one ray with their name on it. A ray burns black when they are out and turns red when the bomb is coming to them.
- **State is obvious at a glance.** The whole phone turns red when you get the bomb.
- **Long names must fit.** Test every screen with a 12-character name and at 360 px wide.

### Do not use

- Purple or blue gradients, glassmorphism, glows, blurred blobs
- Near-black backgrounds with one neon accent. Our cream is poster paper: never pair it with a serif or terracotta
- Generic hero text, such as "Welcome to the ultimate party game"
- Grids of identical rounded cards with soft grey shadows
- Default component-library looks, Inter or system fonts as the visual identity
- Emoji as icons or artwork, including 💣 and 💥
- Small all-caps labels above headings, "→" on buttons, one highlighted word in a headline
- Fade-and-slide-up entrances on everything, confetti libraries

### Motion

Motion explains the game: the bomb flies from one player to the next, then explodes. The holder's lob is always the same length and speed. The explosion shakes the screen, then a stamp marks the player out. Animate `transform` and `opacity` only and test on a mid-range Android phone. Respect `prefers-reduced-motion`. Nothing may speed up because the fuse is ending, only because the round has lasted long.

### Sound

- Everything is generated in `web/src/sound.ts` with the Web Audio API. No audio files.
- **Ticking follows the bomb's mood, so time since the round started, never time left.** After the last mood it keeps getting a little faster with the danger steps, which know nothing about the fuse.
- The projector ticks and booms. A phone only ticks while it holds the bomb, and only booms when it is the one that blew up. Forty phones at once would be mush. Without a big screen, every player's device booms.
- Browsers block sound until a tap. The first tap or key press anywhere turns it on; until then the projector shows a crossed-out speaker and phones say "Tap anywhere for sound". Never queue sounds while blocked.

### Host stats panel

A small corner panel on the projector, closed by default: players connected, passes made (counted by the server, without forced moves) and the round trip to the server. It shows the same pings that catch late timers. Names on the rays keep clear of it.

### Death certificates

A stamped factory document for everyone who goes out, on the projector and on their own phone. Every line is in `shared/certificates.ts`, approved by the owner. Ask before adding or changing any.

- **Tone:** a bored office processing yet another bomb death. Deadpan, specific, a bit brutal. No puns, exclamation marks or emoji, and no university or student jokes.
- Mock what they did, never who they are. The Stroop lines never joke about seeing colours. Gender-neutral throughout.
- The server picks the line (`certify` in `game.ts`), never the same one twice in a game. If they run out, only the facts are shown.
- The explosion pause stays 3 seconds. The certificate stays on the plate for the first 1.8 seconds of the next round instead.

### Words

Short, dry and specific, in sentence case. Say what to do: "Pick your victim", not "Select a player to continue". Errors say what happened and what to do next. No exclamation marks on routine text (the owner asked for "Copied!") and no "Oops!".

### Usability floor

- Touch targets at least 44 px, apart from the visual joke in the Terms task
- Text inputs at least 16 px, so iOS does not zoom
- Use `dvh` and safe-area insets, and stop pull-to-refresh and accidental text selection during play
- Never rely on colour alone, not even in the tasks: every ink has its own pattern and its name
- Choosing among 39 names must be quick on a small phone

## Working in this repo

- Read this file first. If a request conflicts with it, say so.
- Build in thin slices that can be played end to end, starting with join, pass and explode using plain screens.
- Write tests first for the game rules, especially: pass by a non-holder, double pass, pass racing the fuse or the blast, the fair window, overtime, stale or duplicate fuse, holder disconnect, hold limit, reconnect, and two players left.
- Look at every UI change in a browser at phone size and at 1920x1080 before calling it done.
- Before class use, run a simulated game with 40 WebSocket clients.
- Ask before deploying, or before creating or deleting AWS resources. Never commit credentials.
