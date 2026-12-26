# Rate Limiter: progressive design

We begin with one server and one customer. Then we add servers, more customers and trouble, and change the design only when something no longer works.

## One gateway, one bucket

Every request first comes to the **gateway**. It checks who is calling. So it is a good place for the limit, too: a refused request costs almost nothing.

Give each customer a **token bucket**. Sunfarm's bucket holds up to 200 tokens and gets 100 new ones per second. Each request takes one token.

| Moment | What happens | Tokens left |
|---|---|---|
| 08:00:00 | The bucket is full | 200 |
| 08:00:00 | 180 requests at once. All go through | 20 |
| 08:00:01 | One second later, 100 new tokens | 120 |
| 08:00:01 | 150 requests at once. 120 go through, **30 are refused** | 0 |

So the bucket has two numbers. **100 per second** is what Sunfarm paid for. **200** is how much it may send in one moment.

Why not simply count requests per second and start again at zero? Then Sunfarm can send 100 at the very end of one second and 100 at the very beginning of the next. The weather service gets 200 at almost the same moment, and nobody decided that this is fine. With the bucket, you choose the number yourself.

### What the customer sees

A refused request gets the status `429 Too Many Requests` and `Retry-After: 1`: "try again in one second".

One more rule: take the customer's name from the API key that you checked, never from a field that the caller can write. Otherwise, Sunfarm could write "I am Moonfarm" and use somebody else's tokens.

## One bucket for fifty gateways

There are 50 gateways, and Sunfarm's requests arrive at all of them. If each one has its own bucket with 100 per second, Sunfarm can send 50 × 100 = **5,000 per second**. This is exactly what we wanted to stop.

Could each gateway give 100 ÷ 50 = 2 per second? Then a customer whose requests happen to reach only three gateways gets 6 per second, and paid for 100.

So all gateways must use **the same bucket**. Put it into a fast shared store, for example Redis:

```mermaid
flowchart LR
    S["Sunfarm"] --> G1["Gateway 1"]
    S --> G2["Gateway 2"]
    G1 -->|"may I?"| R[("Bucket of Sunfarm")]
    G2 -->|"may I?"| R
    G1 -->|yes| W["Weather service"]
    G2 -->|yes| W
```

### The last token

One token is left. Two gateways ask at the same moment:

1. Gateway 1 reads: 1 token.
2. Gateway 2 reads: 1 token.
3. Both say yes, and both write 0.

Two requests went through with one token. With many gateways, this happens all the time.

So reading, checking and taking must be **one step** that nothing can interrupt. In Redis, this is a short script. It adds the new tokens, looks, takes one if there is one, and answers yes or no. The gateway only sends the question.

The store is in the same region, so 99% of the questions take less than 2 ms. That fits into our 5 ms.

## Two million questions per second

Each request asks the store once. So the store gets **2,000,000 questions per second**. Suppose we measured that one Redis server can do 100,000 of them.

- 2,000,000 ÷ 100,000 = **20 servers**. Take about 30, so that they are not completely full and one can fail.
- Memory: 100,000 customers × 100 bytes = 10 MB. That is nothing.

So we need many servers because of the *questions*, not because of the data.

Which server has Sunfarm's bucket? Calculate it from the customer's number. Then all 50 gateways find the same server, and the last token is still taken only once.

### One very loud customer

Sunfarm's mistake becomes worse: 150,000 requests per second. All these questions go to **one** server, because there is only one bucket. This server can do 100,000. Now the other customers on it wait too, and more servers do not help.

Most of these questions are useless, because the answer is "no" anyway. So let each gateway keep a small memory:

1. The store says: "Sunfarm: no. The next token comes in 10 ms."
2. For these 10 ms, the gateway refuses Sunfarm by itself and does not ask.

Some questions are already on the way when the "no" comes back. So perhaps 15,000 questions per second are left, and not 150,000. The server can do that easily. A "no" may be remembered until the next token. A "yes" may not, because each yes takes a token.

## When the store does not answer

At 03:10, one of the Redis servers dies. Until another one takes over, the gateways cannot know how many tokens are left for its customers. Wait at most 20 ms, and then decide. There are three ways:

| Way | What happens | Good for |
|---|---|---|
| Let it through | Customers notice nothing. For some minutes, there is no limit | Reading the weather: cheap, and the service can protect itself |
| Refuse | Nobody gets through. Answer `503`, because it is our problem and not "too many" | A request that costs us real money, for example an SMS |
| Count alone | Each gateway uses its own small bucket | Something in between |

For the weather API, we **let it through**. An outage of the limiter must not become an outage of the product. But we must see it: count how many requests went through without a check, and wake somebody up if this goes on.

The choice belongs to each kind of request, and you make it *before* the bad night.

Then the server comes back, and the buckets are gone. They start full. So Sunfarm can send up to 200 extra requests, once. For a limit, this is fine. For an invoice, it would not be, and that is why the bill needs its own count.

## Changing a limit, and the whole picture

Sunfarm buys a bigger package: 300 per second. The new number should work within a minute, without a restart.

- The limits are kept in a database. Each gateway holds a **copy of all of them** in memory and asks for changes every 30 seconds.
- If the database is down, the gateways go on with the copy that they have. New limits must wait, and nothing else happens.
- Changing the limit does not empty or fill the bucket. Only the number changes.

```mermaid
flowchart LR
    C["Customer"] --> G["Gateways"]
    G -->|"may I?"| R[("Buckets, 30 servers")]
    G -->|yes| W["Weather service"]
    G -.->|"429"| C
    D[("Limits")] -->|"every 30 s"| G
```

### Say it in two minutes

> "Each customer has a token bucket: 100 per second, and up to 200 at once. The check is in the gateway, after the API key. With 50 gateways, the bucket has to be shared, so it is in Redis. A small script checks and takes the token in one step, because otherwise two gateways can spend the same one.
>
> We have two million checks per second, and one Redis server does 100,000. So I split the buckets over about 30 servers, by customer. One loud customer can still fill one server. So a gateway remembers a 'no' until the next token comes.
>
> If Redis does not answer within 20 ms, reading requests go through and we get an alarm. For expensive requests, I would refuse. The price of this design is one extra millisecond per request, and no exact limit while a Redis server is down."
