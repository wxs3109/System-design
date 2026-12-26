# Designing a payment processing system

Mia buys a lamp for 80 euros on a big shopping site. The lamp comes from Tom's shop. Mia's card is charged once, Tom gets 76 euros, and the site keeps 4.

Build the part of the site that moves this money. The card itself is charged by a **payment company**. It talks to the banks.

## The numbers

| | |
|---|---|
| Payments per day | 1 million, that is about 12 per second |
| The busiest time | 120 per second |
| Speed | 99% within 2 seconds |
| Mistakes with money | none that we do not find within a day |

This is one of the few cases where the traffic is small. The hard part is that every step must be right.

## What it promises

- One click on "Pay" costs Mia 80 euros at most once, even if she clicks again or the network breaks.
- For each cent, we can say where it came from and where it went.
- The buyer always gets an answer: paid, refused, or "we are checking".
- We never see or save a card number.

Not part of the task: finding stolen cards, taxes, and changing between currencies.

## How to use this case

First, take 30 minutes and [try it yourself](02-payment-processing-review-and-practice.md). Then read [the design](01-payment-processing-progressive-design-mainline.md) step by step.
