# Which way does the traffic come in?

Many applications have a door, the [API gateway](../01-common-basic-system/02-api-gateway/README.md). But not everything should go through it. Take the [chat](04-chat-system/README.md) as an example. Mia does four things, and each of them needs its own way:

| What Mia does | What it is like | Its way |
|---|---|---|
| She logs in and loads old messages | Small and short | Through the gateway |
| She sends a video of 200 MB | Large | **Directly to the object storage**, with a signed address |
| She waits for new messages | A connection that is open for hours | Its own **connection servers** |
| She looks at Ben's profile picture | The same for everybody | From the **CDN** |

On a phone with 10 Mbit per second, the video needs 160 seconds. If it went through the gateway, it would take up a place there for all that time. With many such videos, there are no places left, and people who want to log in must wait.

There are two more ways that you may need:

- **Very many small events**, such as the positions of 500,000 drivers. They go to their own entrance, and from there directly into memory or a queue.
- **Calls from outside**, such as "the payment worked". They come from another company and not from a user. So check the signature. The same call may also come twice.

In an interview, ask yourself for each thing that a user does: *Is it large? Does it stay open? Is it the same for everybody? Are there very many of them?* If the answer is always "no", it goes through the gateway. That is most of them.

And each way needs its own check of who is coming. The signed address for the video is valid for one file and for some minutes.
