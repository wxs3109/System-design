# Design a Ticket Booking System

A famous band plays in a stadium with 50,000 seats. The sale starts on Friday at 10:00. Ten million people want to buy. Leo wants seat 14-C.

Build the system that sells the tickets.

## The numbers

| | |
|---|---|
| Seats at this concert | 50,000 |
| People who come at 10:00 | 10 million |
| Tickets in one order, on average | 2.5 |
| Time to pay after choosing a seat | 10 minutes |
| Tickets for each account and concert | at most 6 |

## What it promises

- **One seat is never sold to two people.** This is the most important promise.
- Whoever has chosen a seat has ten minutes to pay. If they do not pay, the seat is free again.
- Whoever pays too late gets the money back.
- At 10:00, the website does not break. People may have to wait, and they see that they are waiting.

Not part of the task: different prices during the sale, selling tickets on to others, and checking tickets at the door. The card payment is done by another company.

## How to use this case

First, take 30 minutes and [try it yourself](02-ticket-booking-review-and-practice.md). Then read [the design](01-ticket-booking-progressive-design-mainline.md) step by step.
