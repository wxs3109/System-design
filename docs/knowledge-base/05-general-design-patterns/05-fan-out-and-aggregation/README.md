# Fan-out and Aggregation

In an app for birdwatchers, Ana follows 200 people. When she opens the app, she wants to see the newest photos of all 200.

There are two ways to do this. You can prepare Ana's list each time somebody posts, or you can put it together when she opens the app.

## Deciding where to do the work

**Fan-out on write:** when Karl posts a photo, write one line into the list of each of his followers. When Ana opens the app, read *one* list.

**Fan-out on read:** when Karl posts a photo, save it once. When Ana opens the app, ask for the newest photos of all 200 people and put them together.

Which one is better? Calculate it. There are 20 posts per second, and a post has 150 followers on average. The app is opened 2,000 times per second, and like Ana, people follow 200 others on average.

| | When people post | When people open the app |
|---|---:|---:|
| On write | 20 × 150 = 3,000 lines written per second | 2,000 lists read per second |
| On read | 20 photos saved per second | 2,000 × 200 = **400,000** reads per second |

People look far more often than they post. So here, the work at posting time is much cheaper.

### Then a film star joins

She has 10 million followers. One photo means 10 million lines. If the app can write 50,000 lines per second, this takes 200 seconds, and Karl's photo waits behind them.

So use **both** ways:

```mermaid
flowchart TD
  K[Karl posts] -->|150 lines| L[Prepared lists]
  F[Film star posts] -->|saved once| P[Her photos]
  L --> A[Ana opens the app]
  P --> A
```

Ana's app reads her prepared list, and then the newest photos of the two stars that she follows. That is 3 reads and not 1, and nobody has to write 10 million lines.

From how many followers is somebody a "star"? There is no magic number. Ask how long the writing takes, and what you have promised.

## Completion and partial results

Karl posts a photo. When is it "done"?

| Moment | What is true |
|---|---|
| The photo is saved, with a note "share photo 9" | Karl sees "posted". From here on, nothing gets lost |
| All sharing jobs are in the queue | Nobody is forgotten, but some lists do not have it yet |
| All 150 lists have it | All followers can see it |

Karl gets his answer after the *first* line. So the app needs a second promise for the last line, for example "after 30 seconds, 99% of the followers can see the photo". Measure it in the lists. An empty queue does not prove that every list is right.

**Cut large jobs into pieces.** Somebody with 10,000 followers gives 10 jobs with 1,000 each. If job 7 fails, only job 7 is done again. Some followers then get the same line twice. So let `(reader, photo)` be unique, and the second line changes nothing.

### When you ask many and one does not answer

The other direction has a similar question. Ana searches for "kingfisher". The photos are on five servers, and the app asks all five. After 200 ms, four have answered. Should it wait for the fifth?

Look at what the result is for:

- **Photos to look at:** show what you have. A few photos are missing, and that is all right.
- **A sum**, such as "how many kingfishers were seen this year?": do not show it as if it were complete. A sum with a missing part is simply wrong.

## Stable sorting and pagination

Ana's app now has three sources: her own list and two stars. How does it make one page of 10 photos?

Each source sends its newest 10, sorted by time. If two photos have the same time, the higher photo number comes first. All sources and the app use this same rule. Otherwise, two photos can change places each time. Then the app puts them together and takes the 10 newest.

### The second page

Ana scrolls down. The simple idea is "skip the first 10 and give me the next 10". But in the meantime, three new photos have arrived at the top:

| | Page 1 showed | "Skip 10" now begins at |
|---|---|---|
| Before | Photos 1 to 10 | |
| After 3 new photos | | The old photo **8**. Ana sees 8, 9 and 10 again |

So do not count. Remember the **last photo** that Ana saw, for example "14:05, number 812", and ask each source: "Give me 10 that are older than this." New photos at the top do not change the answer.

### Deleted photos

Karl deletes a photo, but its number is still in 150 lists. That is no problem if the lists hold only the *number*. When Ana opens the app, it looks up the photo, does not find it, and leaves it out. The old lines can be cleaned up later. Check at the same moment if Ana may still see it, for example if Karl has blocked her.
