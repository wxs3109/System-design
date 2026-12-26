# The day after, and your turn

It is over, and everybody is tired. Now comes the part that is worth the most: to make sure that it does not happen again.

## Not "who", but "why was it possible?"

Tim had typed in a wrong setting: `10` and not `1000`. After that, nothing worked for 50 minutes. One could write: "Mistake by Tim. He will be more careful."

Then nothing changes. Next month, somebody else types a wrong number. And everybody learns: if you make a mistake, better say nothing.

So write down what happened **without blaming anybody**. Not because it is polite, but because you need the truth. Then ask on:

| Question | What we find |
|---|---|
| Why could a wrong number get in? | Nothing checks it |
| Why did it hit all customers at once? | The setting goes everywhere in the same second |
| Why did it take 20 minutes until somebody noticed? | The alarm waits for 15 minutes |
| Why did it take 30 more minutes to put it right? | Nobody knew how to bring back the old setting |

Four answers, and none of them is "Tim". Such a page is called a **postmortem**. It has a few parts: what the customers noticed, what happened at which minute, why it was possible, and what we will do now.

The last part is the most important one, and it is the one that is most often forgotten. "Be more careful" is not a task. A task is: "Settings go to 1% of the machines first. Ida, until the 15th." With a name and a day. And after a month, somebody looks whether it was done. Two tasks that are done are better than ten on a list.

## Your turn: twice the messages

Take 15 minutes. A company sends messages for shops: "Your order is on its way." This happened yesterday:

- 14:00: a new version of the sending program.
- 14:20: some people get the same message two, three, ten times.
- 14:45: a shop calls the support. No alarm had rung.
- 15:10: the team understands: the new version saves "sent" too late. If it is slow, another program sends the message again.
- 15:40: a corrected version is ready and goes out.
- 16:00: it is over. 90,000 messages too many.

## Self-check

1. What should have happened at 14:45, and not only at 15:40?
2. Which alarm was missing?
3. When it was over at 16:00, what do you look at to be sure?
4. Write three tasks. None of them may be "test better".

## Answers

1. Go back to the old version, at once. Understanding it could wait. Or stop sending completely: a message that comes one hour later is better than ten.
2. "More messages sent than orders shipped." A message that is sent twice is not an error, so the normal alarms saw nothing.
3. Sent messages per order: 1 again, for 15 minutes. And whether there are still old copies waiting in the queue.
4. For example, all until the 15th: Ida gives each message a number, and the sending company ignores a number that it already knows. Omar adds an alarm for more than 1.1 messages per order. Ana sends new versions to 1% of the shops first, for 30 minutes.
