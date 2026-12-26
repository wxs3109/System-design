# Chat System: Case review

The short answer to the [practice](02-chat-system-review-and-practice.md).

| Question | Answer |
|---|---|
| New messages? | One open connection for each device |
| How many? | 60 million devices ÷ 200,000 = 300 gateways |
| How much data? | 8 billion per day, 93,000 per second, 2.4 TB per day. Cut by chat |
| Where is Ben? | A shared list: device → gateway. It may be wrong, because the message is saved |
| Same order? | One counter for each chat, given out by the database |
| When "sent"? | After it is saved |
| No answer? | Send again with the same ID |
| Ben was away? | His app compares its last number and gets the rest. Each device does this alone |
| Group of 100? | Save once. Change 100 lists and send to about 150 devices, behind a queue |
| Read? | One number for each person and chat |

If you missed one, read its page in [the design](01-chat-system-the-main-line-of-progressive-design.md) again. Three days later, draw everything from memory.
