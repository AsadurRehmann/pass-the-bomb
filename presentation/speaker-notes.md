# Pass the Bomb: speaker notes

**To present:** open `pass-the-bomb-slides.html` in Chrome. It works without internet. Press **F** for full screen. Move with the arrow keys, Space, a click or a clicker. **B** blacks out the screen. A refresh keeps your slide.

**The ending:** on slide 12, one more press sets off the bomb, with sound. Take all questions first. Going back resets it.

## 1. Pass the Bomb

Pass the Bomb is a live party game that runs on the cloud. Up to 40 people play at once, each on their own phone. Timing is everything here: a message that arrives late can put you out.

## 2. The cloud is invisible and dull to watch

A message, a timer, a saved record. These are the building blocks of the cloud, and there is nothing to look at. We wanted people to feel them working, so we turned them into a bomb.

## 3. How a round works

A random player gets the bomb. They do a tiny task, such as catching a button that runs away, then choose who gets it next. Passing does not reset the fuse. When it blows, whoever is holding the bomb is out. Last one left wins.

## 4. Why the cloud, and why serverless

Everyone must see the same game, whatever phone or network they are on, so it needs one shared place on the internet. Serverless means we run code without looking after a server. That fits us: a full game lasts about 12 minutes, then nobody plays for days.

## 5. What each part does

Top row, the game. API Gateway keeps a live connection to each player. Lambda runs the rules. DynamoDB remembers the room. SQS holds the timers and wakes Lambda when one is due. Bottom row, the web page. It is stored in S3, and a small Lambda sends it out. It all runs in AWS's Mumbai region, and one command builds it.

## 6. The hidden fuse

When a round starts, the server picks a secret time from 10 to 20 seconds. It posts a message to SQS that is only delivered after that time. When it arrives, whoever holds the bomb is out. The time is never sent to any screen, so nobody can cheat by looking. A message from an old round is ignored.

## 7. Only one holder

This is an example. Sam's phone sends two passes at almost the same moment. Both say "save only if the room is still version 41". The first one saves, and the room becomes version 42. The second is now out of date, so it is refused. This is called a conditional write, and it means there are never two bombs.

## 8. Things that broke

The lobby flood: every time someone joined, we told everyone. For 40 joins that was about 900 messages. Our own speed limit blocked some, and one player never heard that they were in. Now we wait a quarter of a second and send one update. We also gave the server a higher limit.

The blocked fuse: in a 40-bot game, round 9 never exploded. It had run for over 17 minutes when we stopped it. Our timers start each other: a fuse starts the next round, which starts the next fuse. AWS stops a chain like that after about 16 runs, in case it is a mistake. Each round uses two, so round 9 was blocked. Now we allow that one loop and set our own limits. The room also stores its deadline, as a backup.

## 9. Lose your signal, not your seat

If the holder disconnects, the bomb moves to someone else. In our test on AWS that took 0.15 seconds. Your device keeps a secret key, so you get the same seat when you come back. If you are still gone when the round ends, you are out. If you just stall, the bomb leaves after 8 seconds.

## 10. 40 bots, one full game

This is a real game on AWS with 40 bots. All 40 joined in 2.5 seconds and played 39 rounds in 12 minutes. Every round lasted between 11 and 20 seconds, inside our limits of 10 to 20. AWS blocked nothing, no timer was late, and the backup was never needed.

## 11. Cost, what we learned, what is next

A 40-player game costs about 2 cents. That is our estimate from measured use and AWS prices, before any free allowance. With nobody playing it still costs about a dollar a month, because Lambda keeps checking the timer queue. Our biggest lesson: know the safety limits of the platform. One of them was stopping our game, and we first blamed the wrong thing. Next, we want to play on real phones over campus Wi-Fi.

## 12. Thank you. Any questions?

Take questions here. When you are finished, press once more and let the bomb have the last word.

---

## If someone asks: where the numbers come from

| Slide | Fact | Source |
| --- | --- | --- |
| 1, 3 | Up to 40 players | `MAX_PLAYERS` in `shared/constants.ts` |
| 6 | Fuse of 10 to 20 seconds | `shared/constants.ts`, `startRound` in `server/game.ts` |
| 7 | Save only if the version is unchanged | `server/service.ts`, `server/aws/dynamo-store.ts` |
| 8 | About 900 messages | 902 counted in our local test of 40 joins, before the fix |
| 8 | Messages blocked | 21 "too many requests" errors in the AWS log, first 40-bot run. The limit was 100 a second for everything |
| 8 | Quarter of a second | `lobbyPauseMs: 250` in `server/aws/handlers.ts` |
| 8 | 17 minutes | The stuck round's age was 1,042 seconds in our last reading |
| 8 | AWS blocked the loop | The `RecursiveInvocationsDropped` metric on our timer function: 1,539 on 29 December (UTC), counting repeated tries of the same few messages. AWS also emailed us |
| 8 | About 16 runs | AWS's Lambda guide on recursive loops |
| 8 | Backup, every 2 seconds | How often the big screen, or a host who plays, checks in during a game |
| 9 | 0.15 seconds | One test on AWS: 154 ms after the holder's connection closed |
| 9 | 8 seconds | `HOLD_LIMIT_MS` in `shared/constants.ts` |
| 4, 10 | 40 bots, 2.5 s, 39 rounds, 114 passes, 12 minutes | Full 40-bot game on AWS after the fix, 734 seconds in total |
| 10 | 0 blocked, 0 late | The same AWS metric, and the game server's log, for that game |
| 11 | $0.02 a game | Use measured by CloudWatch in one 40-bot game (11,436 messages, 2,058 Lambda runs) at AWS's Mumbai prices: $0.017 before data transfer |
| 11 | About $1 a month | 1,925 empty queue checks in 30 quiet minutes, at $0.40 per million. AWS's free allowance covers part of it |

**Be honest about these if asked**

- The players in the load test were bots on one computer, not 40 real phones.
- That game was run from a big screen. We have not tried 40 players with a host who plays.
- The AWS bill did not show this game's use yet when these slides were made, so both costs are estimates.
