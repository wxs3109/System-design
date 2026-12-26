# Online and analytical data

It is Monday, nine o'clock. The boss of an online shop opens the report "Sales per city and month, last three years". At the same moment, customers complain that they cannot pay. What do the two have to do with each other?

Both use the same database. The report reads 60 million orders. It takes the disk, the memory and the processor for four minutes. The payment needs only three rows, but it must wait in line.

## OLTP and OLAP workloads

The two kinds of work have names, and they are different in every way:

| | Online work (**OLTP**) | Analytical work (**OLAP**) |
|---|---|---|
| Example | Pay order 501 | Sales per city, three years |
| Rows read | 3 | 60 million |
| How often | 1,000 times per second | 20 times a day |
| Who waits | A customer, for a tenth of a second | An employee, for four minutes |
| How fresh | Now | Yesterday evening is fine |

The last row is the way out. If yesterday's data is good enough, the report does not need the live database at all.

## Row versus column storage

An order has 30 fields: customer, address, city, date, amount and so on. The database keeps the fields of one order together. This is **row storage**. To pay order 501, it reads one place and has everything.

The report needs only three of the 30 fields: city, date and amount. But it must read all 30, because they lie together. With 600 bytes per order, 60 million orders are 36 GB.

**Column storage** keeps all the cities together, all the dates together, and all the amounts together. Now the report reads only three columns. At 20 bytes for the three, that is 1.2 GB, 30 times less. And a column compresses well, because "Berlin, Berlin, Berlin" repeats.

The price: *one* new order has fields for 30 different places. So a column store likes to write many rows in one go. That is good for reports, and bad for a checkout.

## Isolating the transaction path

So give the reports a store of their own:

```mermaid
flowchart TD
  A[Customer] -->|pays| B[Order database]
  B -.->|copy, a little later| C[Analytical store]
  D[Report] -->|reads| C
```

The customer never waits for the copy. If the analytical store is down, people can still pay, and only the report is late.

How much do you have to build? Begin small:

1. **One heavy report per day:** run it at night, or on a [replica](../../05-general-design-patterns/02-read-scaling-and-derived-read-model/README.md) of the database.
2. **The same sums again and again:** keep a small table with the sales per day and city.
3. **Many people, many different questions, years of history:** a real analytical store with columns.

The third is often called a **data warehouse**: tables in a fixed form, ready for questions. Examples are BigQuery and Snowflake.

## Which data is authoritative?

The dashboard says that the customer's order is "paid". The order database says "refunded". The order database is right. The dashboard shows a copy from last night.

So use the copy to *understand*, and the source to *act*. "How many refunds did we have last month?" can come from the copy. "May I send this parcel?" must ask the source.

## Measurable freshness targets

"The report should be real-time." Do not write this down. Ask instead what somebody does with the number. For the shop:

- **Sales today, on the screen in the office:** 99% of the orders appear within five minutes.
- **The monthly report for the tax office:** it is closed on the third day of the next month. If an order from last month arrives later, there is a corrected second version.

The second point shows a trap. An order is paid on 31 January at 23:59, but it reaches the analytical store on 1 February. To which month does it belong? To January, because that is when it was paid. So sort the orders by the time of the payment, not by the time of their arrival. And wait a little before you close a month.
