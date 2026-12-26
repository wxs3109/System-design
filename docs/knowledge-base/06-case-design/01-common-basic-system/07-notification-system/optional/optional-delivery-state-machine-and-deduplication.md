# Optional: delivery state machine and deduplication

What exactly can go wrong between "I will send it" and "it is sent"? Go through delivery 1, the mail to Mia, and stop the program in each line:

| Step | If the sender stops here | Then |
|---|---|---|
| 1. Status `WAITING` → `SENDING` | Nothing was sent | Try again |
| 2. Call the mail company | We do not know | Ask, or decide |
| 3. The company answers "I have it, number m-77" | It was sent, but our table says `SENDING` | Ask, or decide |
| 4. Status `SENDING` → `SENT`, number m-77 | All is fine | |

After a restart, the cases 1, 2 and 3 look the **same**: the row says `SENDING`. So "try again" is wrong sometimes, and "do not try again" is wrong sometimes, too.

## Ask or decide

- Some companies answer the question "Do you have a message with our number 1?". This is the best way. Ask, and write down the answer.
- Some accept our number with the call and throw away a repeat. Then trying again is always safe. But look how long they remember it. If it is 24 hours, do not try again after two days.
- Some offer nothing. Then the kind of the message decides: send a login code again, and leave an advertisement.

## How long do we keep the key of a team?

The order team tries again after seconds, perhaps after an hour. If we keep its keys for some days, we are safe. For ever is not needed. After that time, a second request with the same key would make a new message, and the teams must know that.
