# Pass the Bomb

A live party game for up to 40 people in one room. Everyone plays on their own device, with or without a big screen. One player holds the bomb. Finish a tiny task, pick your victim and throw it. A hidden fuse decides who goes out. Last player wins.

![The projector during a game](docs/projector.jpg)

## Links

| | |
| --- | --- |
| **Play** | https://bmm6x44c0l.execute-api.ap-south-1.amazonaws.com |
| **Source code** | https://github.com/AsadurRehmann/pass-the-bomb |

## How to play

1. Open the link and press **Host a game**. Choose **I'm playing too** to host from your own seat, or **Big screen only** to show the game to a room. Either way you get a QR code, a room code and a join link.
2. Players scan the QR code or open the join link, and enter a nickname. Or they open the same link, press **Join a game** and type the code. You need at least two.
3. Press **Light the fuse**.
4. If you get the bomb, do the task, then choose who gets it next. Passing does not reset the fuse. The home screen has a page to practise the eight tasks.
5. When it blows, whoever is holding it is out. The last player left wins.

Only the host can start the game, and refreshing keeps you as host. If a playing host leaves, another player takes over after 10 seconds until they return. With a big screen, keep its page open for the whole game. Tap or click once to turn the sound on.

![Joining, holding the bomb, choosing a victim, and going out](docs/phones.jpg)

## Run it on your computer

You need Node 22.18 or newer.

```
npm install
npm run dev
```

This prints the address to open. Other devices must be on the same Wi-Fi. To play alone, add bots with the button in the lobby, or with `npm run bots -- ROOM 12`.

| Command | Does |
| --- | --- |
| `npm test` | Runs all tests, including 40 bots playing a full game |
| `npm run build` | Checks the types and builds the web app |
| `npm run simulate -- wss://HOST/ws 40` | Plays a full game with 40 bots against a server and prints a report |

## Put it on AWS

Sign in with the AWS CLI first (`aws login`). It deploys to Mumbai (`ap-south-1`).

| Command | Does |
| --- | --- |
| `npm run aws:preview` | Writes the CloudFormation template without touching AWS |
| `npm run aws:deploy` | Builds and deploys everything, then prints the links |
| `npm run aws:destroy` | Deletes everything the deploy made. Asks first |

## How it works

- **Web app:** Preact, TypeScript and Vite. One app for hosts and players.
- **Server:** API Gateway WebSocket, Lambda and DynamoDB, with SQS delayed messages as timers. Another small Lambda serves the website from a private S3 bucket.
- **Fair play:** the server owns all game state. Players' devices only ask, and only the current holder can pass. The fuse time is never sent to any screen.
- **Same rules everywhere:** the rules are pure functions in `server/game.ts`, used by both the local server and AWS.

```
shared/   message types and constants
server/   game rules, local server, bots, and the AWS handlers in aws/
web/      the web app
infra/    the CDK stack and the deploy script
design/   the original mock screens and the screenshot scripts
```

The design rules and the reasons behind each decision are in [CLAUDE.md](CLAUDE.md).

## Credits

All artwork and sound is made for this game. The typeface is [Archivo](https://github.com/Omnibus-Type/Archivo), under the [SIL Open Font License](web/public/fonts/OFL.txt).
