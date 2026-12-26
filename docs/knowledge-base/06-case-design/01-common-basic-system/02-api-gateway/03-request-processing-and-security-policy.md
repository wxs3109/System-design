# Who is asking?

30,000 times per second, the gateway has to know who is asking. How?

## A token that explains itself

At the login, Mia gets a text that is signed by us, a [token](../../../07-security-and-observability/01-authentication-and-authorization/README.md):

```text
{"who": "mia", "until": "10:15"}  +  signature
```

The gateway checks the signature with a key that it has in memory. This takes less than a millisecond, and it needs no database. If somebody changes "mia" to "ben", the signature is wrong.

The price: we cannot take the token back. If Mia's phone is stolen at 10:01, the thief can use it until 10:15. So the token lives only for 15 minutes, and the app gets a new one with a second, longer token. This second one is checked in the database. There we can say no.

If 15 minutes are too long, for example for a bank, the gateway asks a small, fast store each time: "Is this login still valid?" This costs a millisecond or two, and one more thing that can break.

## Passing the name on

The gateway writes the result into a header, `X-User: mia`, and sends it to the order service.

What if somebody sends this header *himself*, from outside? Then he could be anybody. So the gateway does two things: it **deletes** this header from every request that comes in, and only then writes its own one. And the services accept requests only from the gateway, not directly from the internet.

This is a favorite question in interviews, because it is easy to forget.
