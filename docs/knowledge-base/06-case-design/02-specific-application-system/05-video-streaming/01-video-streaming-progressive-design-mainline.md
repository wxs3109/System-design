# Video streaming: progressive design

## Many versions, in small pieces

Mia's film has 4 GB for 20 minutes. That is 27 Mbit per second. Ben's train has 2 Mbit per second. If he loaded this file, he would wait 13 seconds for each second of film.

So make **several versions** of each film:

| version | needs | for |
|---|---|---|
| 240p | 0.5 Mbit/s | a bad connection |
| 480p | 1.5 Mbit/s | a phone in the train |
| 1080p | 5 Mbit/s | a laptop |
| 4K | 16 Mbit/s | a large television |

But Ben's connection changes all the time: good at the station, bad in the tunnel. Which version should he get? He should be able to **change in the middle**. So cut each version into pieces of 4 seconds. Piece 31 has the same 4 seconds of the film in every version.

A small text file, the **list**, says where the pieces are. The player on Ben's phone reads it and decides *by itself*, for each piece: "The last piece came quickly, so I take the next one in 480p. This one was slow, so now 240p." It always loads some pieces in advance, about 30 seconds. So he can go through a short tunnel and notices nothing.

Our servers decide nothing. They only give out files. This is what makes it cheap.

Why 4 seconds, and not 40? With short pieces, the player can change sooner. But with 1 second, there would be four times as many files and requests.

## Ready after some minutes

The upload goes directly to the [object storage](../../01-common-basic-system/05-object-storage/README.md), in parts, so that it can go on after a break. Then the versions must be made. This is heavy work: one machine needs about an hour for Mia's film.

But we have already cut the film into pieces. So 300 pieces × 4 versions are **1,200 small jobs**, and 100 machines can work on them at the same time.

```mermaid
flowchart LR
    U["Upload"] --> O[("Object storage")]
    O --> C["Cut into 300 pieces"]
    C --> Q["1,200 jobs"]
    Q --> W["100 machines"]
    W --> O
    W --> L["When all are done:<br/>write the list"]
```

One job takes some seconds. If a machine breaks, only its job is done again. Its result has a fixed name, `film-9/480p/31`. So doing it twice does no harm.

The **list is written last**. Before it is there, the film does not exist for anybody. So nobody sees half a film. To be faster, publish it already when 480p is ready, and add the other versions later.

500,000 films per day come very unevenly. So the jobs wait in a queue, and we add machines when it gets long. Small versions of new films go first.

## 10 million people at the same time

100 million hours per day. How many people watch at one moment, on average?

```text
100 million hours ÷ 24 hours  ≈ 4 million people at the same time
4 million × 3 Mbit/s          = 12 Tbit per second
```

In the evening, 10 million people watch, and it is 30 Tbit per second. To send all of this from one place would be very expensive, and for many people it would be too far away.

But it is always the same files. Most people watch a few films. So the pieces lie in a [CDN](../../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md), on thousands of machines near the people. The pieces never change, so they can stay there for a long time.

If 95% of the bytes come from there, we send only the other 5% ourselves: 1.5 Tbit per second in the evening. If it falls to 90%, it is **twice as much** for us. So this is the number to watch.

- **A new part of a famous series, tonight at 20:00.** Send it to the CDN in the afternoon. Otherwise a million people ask for the same piece at the same moment, and nobody has it.
- **Old films that nobody watches.** Of 100 films, perhaps 80 are watched almost never. Do not keep four versions of them in fast storage. Keep one in cheap storage, and make the others when somebody asks.

**Who may watch?** The page asks our server, and gets a signed address that is valid for some hours. The CDN checks only the signature and the end time.

### Say it in two minutes

> "Each film is made in several versions, and each version is cut into pieces of 4 seconds. The player chooses the version for each piece by itself. So it fits to a connection that changes.
>
> Because of the pieces, 100 machines can work on one film at the same time. The list of the pieces is written last. So a film appears only when it is complete.
>
> About 4 million people watch at the same time, which is 12 Tbit per second. This comes from a CDN. What counts is how much of it is found there.
>
> The price: each film is stored several times. So old films keep only one version."
