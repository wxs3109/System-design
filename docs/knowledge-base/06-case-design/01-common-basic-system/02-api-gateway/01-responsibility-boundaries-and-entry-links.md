# What the gateway does

Mia opens "My orders" in the app. The request `GET /orders` comes to the gateway. It does five things, always in this order:

1. **Is this a request at all?** Too large, or strange? Then stop here.
2. **Who is it?** Check the signed token from the login. It says "Mia".
3. **Is it too much?** Mia may send 20 requests per second.
4. **Where does it go?** `/orders` belongs to the order service.
5. **Pass it on,** wait for the answer, and give it back.

The cheap checks come first. So a bad request costs almost nothing.

## What does not belong here

The gateway knows that this is Mia. Does it also check whether order 551 is *hers*? No. For this, it would have to look into the orders. Tomorrow it would have to know the rules of all 60 services. Each change in any service would need a change at the door, and everybody would wait for the same team.

So there is a simple rule:

| At the gateway | In the service |
|---|---|
| the same for all services | depends on the data of this service |
| "Is this Mia?" | "May Mia see order 551?" |
| "20 requests per second" | "Only one refund for each order" |

## Large files take another way

Mia uploads a video of 2 GB. If it goes through the gateway, it takes the place of thousands of small requests. So the gateway only gives her a signed address, and she uploads directly to the object storage.

## If the gateway breaks

All 60 services are behind this door. So run many copies of it, more than you need for the work. A copy keeps nothing for itself, so any of them can take any request.

The copies get their rules, such as "`/orders` goes there", from a central place. If that place is down, they go on with the last rules. New rules first go to one copy. If it makes errors, take them back, before all copies have them.
