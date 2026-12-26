# Collaborative editor

Mia and Ben write in the same document at the same time, as in Google Docs. Both see at once what the other one writes. This is one page about the hard part. You do not need to practice this case.

## Two changes at the same moment

The text is `HAT`. At the same moment,

- Mia writes a `C` at place 0. She wants `CHAT`.
- Ben writes an `S` at place 3. He wants `HATS`.

Together, it should be `CHATS`. But Mia's computer has `CHAT` now, and gets from Ben: "S at place 3". It writes `CHAST`. This is wrong, because Mia's `C` has moved everything by one place.

There are two known solutions.

**1. Change the places (operational transformation, OT).** A server decides on one order: first Mia, then Ben. It sees that Ben did not know about Mia's `C` yet. So it changes his "place 3" to "place 4" and sends that to everybody. Google Docs works like this.

**2. Names instead of places (CRDT).** Each letter gets its own name that never changes, for example `ben-17`. Ben says: "S **after** the letter `x3`", and `x3` is the `T`. It does not matter how many letters are written before it. This works even without a server in the middle, and after hours without internet. But each letter needs more space for its name.

In an interview, take the first one if there is a server anyway.

## The system around it

- **One document lives on one machine.** All people who write in it are connected to it, as in a [chat](../04-chat-system/README.md). So this machine can decide on the order. Two documents have nothing to do with each other, so with more machines we can have more documents.
- **Each change is saved** with a number, 1, 2, 3, … and only then sent to the others. Whoever was offline asks: "Give me everything after 812."
- **From time to time, the full text is saved.** Otherwise, a computer that opens the document would have to go through 200,000 small changes.
- **Where the others have their cursor** is not saved. If it gets lost, a new one comes in a moment.

**What to remember:** a place in the text is right only for the moment when it was written. So change the places, or use names.
