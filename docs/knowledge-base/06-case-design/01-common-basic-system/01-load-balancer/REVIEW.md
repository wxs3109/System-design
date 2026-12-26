# Load Balancer: design review

The short answer to the [practice](02-load-balancer-review-and-practice.md).

| Question | Answer |
|---|---|
| Who gets the next request? | Of two random servers, the one with fewer open requests |
| Dead server? | Three missing answers, 2 seconds apart. Failing requests show it earlier |
| All look dead? | Probably the check is wrong. Go on sending |
| New version? | No new requests, finish the open ones, restart, then the next server |
| The load balancer breaks? | Three of them, two are enough. Another one takes the address |
| The central list is down? | Keep the last list |
