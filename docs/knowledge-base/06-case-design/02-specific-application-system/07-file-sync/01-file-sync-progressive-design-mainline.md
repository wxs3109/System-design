# File Sync: Progressive Design Mainline

We follow Ana's folder "Trip".

## A file has two parts

Ana saves `plan.docx` on her laptop. What has to go to the server? Two very different things:

| | What | Size | Where |
|---|---|---|---|
| **The content** | the bytes of the file | 1 MB, or 50 GB | [Object storage](../../../03-data-and-storage/06-large-object-and-object-storage/README.md) |
| **The facts** | name, folder, version, who may see it | some hundred bytes | Database |

One exabyte in a database would be far too expensive. And "Which files are in this folder?" is no question for a storage of bytes. So we take both.

The order is important:

1. The laptop uploads the content under a new name, for example `c-7f3a`. Old content is never overwritten.
2. Then it tells our server: "`plan.docx` now has the content `c-7f3a`." The server writes this into the database.

| file | folder | name | version | content |
|---|---|---|---|---|
| 501 | Trip | plan.docx | 6 | `c-1b20` |
| 501 | Trip | plan.docx | 7 | `c-7f3a` |

If the laptop dies after step 1, there is some content that nobody uses. A program cleans it up later. If we did it the other way round, Ben would see version 7 and could not open it.

The old version stays in the table. So "bring back the version of yesterday" costs almost nothing.

## A video of 2 GB on hotel Wi-Fi

Ana uploads `beach.mp4`. At 2 MB per second, this takes 17 minutes. After 15 minutes, the Wi-Fi breaks. Should she start again?

Cut the file into **pieces of 4 MB**. That makes 500 pieces. Each piece is uploaded alone. After a break, the laptop asks: "Which pieces do you have?" and sends only the rest. At most one piece is sent twice.

Each piece gets its name from its content: we calculate a **hash**, a kind of fingerprint, for example `p-91c4`. The same bytes always give the same name. This gives us two presents:

- **We see if a piece arrived correctly.** Calculate the fingerprint again and compare.
- **We do not send what is already there.** Ana cuts nothing out of the video, but changes ten seconds in the middle, with the same size. Only 3 of 500 pieces have a new fingerprint. So she sends 12 MB instead of 2 GB.

Then the row in the database contains a list of pieces: `beach.mp4`, version 2: `p-91c4, p-0d7e, …`.

And do the bytes go through our servers? No. Our server gives the laptop a signed address for each piece, and the laptop sends it directly to the object storage. Our servers only see small requests.

One warning: "Is this piece already there?" is answered only for Ana's **own** files. Otherwise somebody could find out if a stranger has a certain document.

## What has changed since yesterday?

Ana's phone was off for a day. Now it has to know what is new. It could ask for a list of all files and compare. With 40,000 files, this is a long list for perhaps three changes.

So write a **diary** for each folder. Every change gets the next number:

| folder | number | what |
|---|---|---|
| Trip | 118 | `plan.docx` has version 7 |
| Trip | 119 | `beach.mp4` is new |
| Trip | 120 | `old.txt` was deleted |

The phone remembers only one number: "I have Trip up to 117." It asks "What came after 117?", gets three lines, and downloads two files.

The new version and the line in the diary are written in **one transaction**. So there is never a version that the diary does not know. This is easy if all facts about one folder are in the same database. So we cut the data by folder.

How many changes are there? 50 million people × 10 are 500 million per day, about 6,000 per second. Spread over many folders, this is easy.

A phone that was off for a year? We do not keep the diary for ever. If its number is too old, it gets the whole list once, and then goes on with the diary.

## Telling the other devices

If Ben is online, he should see Ana's change within 15 seconds. If all 150 million devices ask every 10 seconds, that is 15 million questions per second. Nearly all the answers are "nothing new".

It is the same problem as in the [chat system](../04-chat-system/README.md), and the answer is the same: a device that is switched on keeps **one connection open**. When folder Trip has something new, we send a very short message to all its devices: "Trip has something new."

```mermaid
sequenceDiagram
    participant L as Ana's laptop
    participant O as Object storage
    participant S as Server
    participant B as Ben's laptop
    L->>O: pieces
    L->>S: plan.docx, version 7
    S->>S: version and line 118, together
    S-->>B: "Trip has something new"
    B->>S: what came after 117?
    S->>B: line 118
    B->>O: get the new pieces
```

The message does not say *what* is new. It is only a bell. So it may get lost, or ring twice. In any case, Ben's laptop asks with its number and gets the right answer. And it also asks once every few minutes by itself, in case a bell got lost.

If a folder is shared with 5,000 people, do not ring all the bells in the same second. Spread them over ten seconds.

## Two people, one file, no internet

Ana sits on a plane and changes `plan.docx`. Ben sits on a train and changes it, too. Both have version 7. In the evening, both are online again.

If the later one simply wins, one of them loses the work of a whole afternoon. So each device says **on which version its change is based**:

- Ana: "Here is my change. It is based on version 7." The newest one is 7. So she gets version 8.
- Ben: "Here is my change. It is based on version 7." But the newest one is 8 now. The server says no.

The server checks this with one update, as for a [seat in a theater](../08-ticket-booking/01-ticket-booking-progressive-design-mainline.md#two-people-one-seat): "set version 8 *if the newest is still 7*".

And what does Ben's laptop do? It cannot put two Word files together. So it keeps both:

```text
plan.docx                          ← Ana's version 8
plan (Ben's copy, 10 March).docx   ← Ben's version
```

Both people see both files and decide. This is not elegant. But **no work is lost**, and this is what we promised.

## Stop sharing, and the whole picture

Ana removes Ben from the folder. 60 seconds later, he must not be able to download anything.

Each request for the diary or for an address asks the database: "May Ben see this folder?" So this stops at once. But he may still have some signed addresses for pieces. These work without asking us. So they must not live long: **50 seconds**. After this time, they are dead.

What Ben has already downloaded is on his laptop. We can ask his app to delete it, but we cannot force it. Say this openly.

**Deleting a file** means: write "deleted" as a new version. The pieces stay for 30 days. Only then a program removes them, and only if no other file uses them.

| What breaks | What happens |
|---|---|
| The open connections | Devices ask every few minutes. Changes come later, but they come |
| The database of one folder | Its copy takes over. For some seconds, nobody can save there. The laptop keeps the changes and tries again |
| An upload | It goes on with the missing pieces |

### Say it in two minutes

> "The content goes into object storage, and the facts into a database. First upload the content, then write the new version. So nobody sees a version that cannot be opened.
>
> Files are cut into pieces of 4 MB with a fingerprint. So a broken upload goes on, and only changed pieces are sent.
>
> Each folder has a diary with numbers. A device remembers its last number and asks what came after it. An open connection rings a bell when there is something new. If the bell gets lost, the numbers still give the right answer.
>
> A change says on which version it is based. If this is not the newest one any more, we keep both files.
>
> The price: people sometimes have to clean up two copies, and we store old pieces for 30 days."
