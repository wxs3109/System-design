# Design an API gateway

A company has 60 services: orders, payments, search, and so on. Its apps should not have to know them. So there is one door for all of them, the **API gateway**: it checks who is asking, and passes the request on to the right service.

You know from [stage 4](../../../04-Infrastructure-Components/03-api-gateway/README.md) what a gateway is. This case is about the hard part: one slow service must not break the whole door.

## The numbers

| | |
|---|---|
| Requests | 30,000 per second |
| Services behind it | 60 |
| The gateway may add | at most 5 ms |
| If one service is down | the other 59 go on as before |

## Three pages

1. [What the door does, and what it does not](01-responsibility-boundaries-and-entry-links.md)
2. [Who is asking?](03-request-processing-and-security-policy.md)
3. [When a service is slow](04-timeout-retry-and-fault-degradation.md). This is the most important one.

Take 20 minutes before you read them, and answer these four questions on paper:

- Which checks belong at the door, and which ones belong in the services?
- How does the door know that a request really comes from Mia, without asking a database each time?
- The search service needs 30 seconds for each answer. What happens to requests for *orders*?
- A request fails. The app, the gateway and the order service each try three times. How many calls reach the database?
