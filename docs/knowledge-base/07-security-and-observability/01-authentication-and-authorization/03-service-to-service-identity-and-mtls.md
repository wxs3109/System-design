# Services among themselves

The photo site has a payment service. Only the order service may charge money. How does it know who is calling?

## It comes from inside, so it is good?

The old answer: "Only our own programs are in this network. So whoever gets here may ask." This works until a single program is broken into. Perhaps it is the one that makes small pictures, with an old library. From there, the attacker can call the payment service, and nobody asks who he is.

So each program needs its own proof. A normal password in a file is possible, but it lies around for years, and it is copied. Better: each program gets a **certificate**, like an identity card. It says "I am `orders`", it is signed by our own office, and it is valid for only one day. A program on each machine brings a new one every few hours, without anybody doing anything.

You know certificates from `https`: your browser checks that it is really talking to the bank. There, only the bank shows one. Here, **both** show one. This is called **mutual TLS**, or mTLS. In the same step, the connection is encrypted.

Now the payment service has a short list:

| Who | May do |
|---|---|
| `orders` | charge |
| `refund-worker` | refund |
| everybody else | nothing |

The program that makes small pictures has a certificate, too. It is a real one, but it is not on the list. So being known is not enough, one must also be allowed. Again the two questions.

Often, this is not in the code of the services. A small program beside each of them, a [proxy](../../04-Infrastructure-Components/10-service-to-service-communication-infrastructure/README.md), does it for all.

## And for whom?

The order service calls: "Charge 30 euros for order 551." The certificate proves that it is the order service. But for *which person*? If the order service has a mistake, it could charge Ben for Mia's order.

So two things go along with the call:

- the **certificate**: who is calling? `orders`
- a **token of the user**: for whom? `mia`. The order service exchanges her token at the login service for one that is made for the payment service.

The payment service checks both. May `orders` charge? And does order 551 belong to Mia?

A tempting shortcut is a simple line `X-User: mia` in the request. Everybody can write such a line. If it ever gets in from outside, anybody can be Mia. So it must be a signed token, as on the page about [tokens](01-identities-sessions-and-tokens.md#self-contained-tokens-jwt).
