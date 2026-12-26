# Design a Proximity Service

Ana stands in the middle of the city and wants coffee. The app shows the cafés within 500 m, the nearest first. Build the service that finds them.

## The numbers

| | |
|---|---|
| Places (cafés, shops, …) | 200 million |
| Searches | 100 million per day, about 1,200 per second. In the evening 5,000 |
| Speed | 99% within 100 ms |
| New or changed places | about 1 million per day, visible within some minutes |

The places do not move. (Cars that move are another case, [ride dispatch](../10-ride-dispatch/README.md).)

## What it promises

- It finds the nearest 20 cafés within the distance, also near a border on our own map.
- It works in the city, where there are a thousand cafés, and in the mountains, where there is one.

Take 20 minutes and [try it yourself](02-proximity-service-review-and-practice.md). Then read [the design](01-proximity-service-the-main-line-of-progressive-design.md).
