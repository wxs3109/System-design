# Primary keys, unique keys and references

A language school uses the email address to identify its students. Then Ana gets a new address. Her old one stands in her student record, in 40 course bookings and in 25 invoices. That is 66 places to change. If you forget one, that booking or invoice belongs to nobody.

## Choosing a stable primary key

The **primary key** names one record for its whole life. So it must never change, and it must never be given to another record. An email address fails twice: Ana can change it, and her old company can give it to a new employee. Phone numbers and user names have the same problem.

So give each student a number without a meaning: `student_id = 8812`. All bookings and invoices point to 8812. If the address changes, you change one place.

Such a number can be made in three ways:

| Way | Good | Watch out |
|---|---|---|
| The database counts: 1, 2, 3 | Small and simple | Outsiders can guess how many students sign up |
| Random | Every server can make one alone | Longer, and new entries land all over the index |
| Time first, then random | Every server can make one alone, and new ones land together | Shows roughly when it was made |

More about them is in [distributed unique IDs](../../02-core-concepts/10-time-ordering-and-unique-id/03-distributed-unique-id.md).

## Business uniqueness beyond the primary key

Ana taps "Book" for the course A1. Nothing seems to happen, so she taps again. Now there are two bookings, 901 and 902. Both have a unique primary key, and she pays twice.

The primary key did its work. It does not know that both rows mean *the same thing*. You must say what "the same" is:

```sql
CREATE TABLE bookings (
    booking_id   BIGINT PRIMARY KEY,
    student_id   BIGINT NOT NULL,
    course_id    BIGINT NOT NULL,
    price_cents  INT NOT NULL,
    UNIQUE (student_id, course_id)
);
```

The second insert fails, and the program shows booking 901.

Could the program simply look first whether there is a booking? No. Two requests at the same moment both look, both find nothing, and both insert. The database checks and writes in one step.

### Unique, but within what?

The school has branches in Berlin and Paris. Each wants a course named "A1 Monday". With `UNIQUE (name)`, Paris gets an error because of a course in Berlin. With `UNIQUE (branch_id, name)`, each branch has its own names. So always ask: unique *within what*? If many companies share one system, the answer usually contains the [company](../08-multi-tenant-data-layout/README.md).

## References and historical snapshots

The booking points to the course with `course_id`. Why does it also have a price? The course has one.

Ana booked for €200. Next month, the course costs €250. If her invoice reads the price from the course, it suddenly says €250. So the booking keeps the price of that day, and nobody ever updates it. This is a **snapshot**.

The name of the teacher is different. If the teacher changes, Ana wants to see the new one. So the page follows the reference and reads it from the course.

One question decides: **if the original changes, should this change, too?** If yes, keep a reference. If no, keep a snapshot.
