# Stateless Scaling and Session Externalization

## When to keep compute stateless

A shop runs on three servers, and each remembers in its own memory who is signed in. Ana signs in on server 1. Her next click goes to server 2, which has never heard of her. She must sign in again.

A server is **stateless** if any other server could handle the next request just as well. Then growing is simple: add a server and send it traffic. Shrinking is simple too, and a crash costs only the requests that were running.

To reach that, the sign-in must be somewhere that every server can use.

## Three ways to manage sessions

### Signed token

The server gives Ana a small text: "user 7, customer, valid until 10:15", with a digital signature. Her app sends it with every request. Any server can check the signature without asking anybody.

The weak point is *taking it back*. Ana's account is blocked at 10:02, but the token says "valid until 10:15", and every server believes it. A short lifetime limits the damage to 13 minutes here. If that is too long, each request must also ask a list of blocked users, and then the big advantage is gone.

Anyone who has the token can read it. The signature prevents changes, not reading. So put no secrets into it.

### Shared session store

Ana's cookie contains only a long random number. The servers look it up in a shared store: "session 8f3a… is user 7".

Signing out works at once: delete the entry, and the next request finds nothing. To block a person completely, deleting one entry is not enough, because Ana's laptop has its own. Disable the *account*, and check it on every request.

The price is one lookup per request, often about a millisecond, and a dependency. If the store is down, nobody can be recognized. So give it replicas.

### Instance memory with sticky routing

The load balancer always sends Ana to server 1. No lookup is needed, and it looks like the easiest way.

But the state is still only in server 1. When it restarts for an update, all its users are signed out. **Sticky routing** makes a loss rarer, not impossible. Use it for speed, never as storage.

### Which one?

| You need | Choose |
|---|---|
| Sign out or block at once | Shared store |
| Many services that check the user, and a delay of some minutes is fine | Signed token |
| Only faster access to data that can be loaded again | Sticky routing as an addition |

## When local caching is compatible with stateless compute

A stateless server may keep things in memory, if losing them only costs time. Test it with the restart question:

- The price list is copied into memory for one minute. After a restart it is read again. This is a **cache**.
- The number of loyalty points is increased in memory and saved every minute. After a restart, points are gone. This is **state**, even if the variable is called `cache`.

Also remember that a new server starts with an empty cache. If ten start at once, all of them ask the database for the same data. Start them one after the other, or let them load the most important data before they get traffic.

## Limits of horizontal scaling

Stateless servers are easy to multiply. What stands behind them is not:

| | 4 servers | 20 servers |
|---|---:|---:|
| Connections per server | 50 | 50 |
| Connections to the database | 200 | 1,000 |
| Limit of the database | 500 | 500 |

With 20 servers, they ask for 1,000 connections, and the database allows 500. Some attempts fail, and if the servers keep trying, the shop can even become *slower* than before. So before you add servers, look for the resource that is full. If it is the database, one partner's API or one very popular product, more servers only push harder. Give all servers together a limit, and divide it among them.

## API Gateway: configuration and rate limiting

A customer may send 1,000 requests/s through ten gateways. Who counts?

- **A shared counter, asked every time.** Exact, but each request pays a round trip.
- **A fixed share of 100/s for each gateway.** Fast, but if all traffic arrives at one gateway, it allows only 100.
- **A block of 50 from the shared counter.** One round trip buys up to 50 requests. But some permits lie unused.

The third way shows a useful pattern: the authority stays outside, and each server borrows a small part of it.
