# Optional: Ordering and delivery states

The app shows small marks next to each message. What does each one mean, and who says it?

| Mark | Meaning | Who knows it |
|---|---|---|
| A clock | No answer from the server yet | Ana's app |
| One check | Saved, with a number | The server's answer |
| Two checks | On one of Ben's devices | Ben's app: "I have up to 42" |
| Blue | Ben has read it | Ben's app: "read up to 42" |

The last two go back to Ana. They are also only numbers that go up. So one can get lost, or come twice, without harm: "up to 45" includes "up to 42".

## Before there is a number

Ana sends "Dinner at 7?" and at once "Or 8?" She sees both immediately, with a clock. They have no numbers yet. The app puts them at the end, in the order in which she wrote them.

Then the answers come: 42 and 44. In between, Ben's "Pizza?" got 43. So the app moves "Pizza?" between them. Now it looks the same as on Ben's phone.

Could "Or 8?" get the smaller number? Yes, if both are on their way at the same time. So the app sends the second one only after the first one is saved. Or it sends them together, in one request.

## A hole that stays

Ben has 42 and gets 44. He asks for 43. Can it be that there is no 43? In our design, the number and the message are saved together or not at all. So there are no holes, and it is right to wait for the answer.

If the numbers came from somewhere else, a number could be taken and never used. Then the server must be able to say: "There is no 43, go on."
