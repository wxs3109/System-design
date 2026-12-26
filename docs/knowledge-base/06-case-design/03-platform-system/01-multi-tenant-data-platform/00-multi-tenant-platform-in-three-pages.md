# A multi-tenant platform in three pages

We follow the company Nordwind. It has a report "Sales", which is refreshed every morning.

## Nobody sees the data of others

Nordwind and 49,999 other companies share the same databases and machines. One set of machines for each company would be simple, but most companies are small and use them ten minutes per day. That would be far too expensive.

So a table has the reports of many companies:

| tenant | report | name |
|---|---|---|
| nordwind | 501 | Sales |
| contoso | 502 | Salaries |

Somebody from Nordwind changes the address in the browser from `/reports/501` to `/reports/502`. If our program only asks "give me report 502", he sees the salaries of another company. This is the worst mistake that such a platform can make.

It is not enough to say: "Every programmer must remember to check." One will forget it. So:

1. The tenant comes **from the login**, never from the address or the request.
2. Every question to the database contains it: `WHERE tenant = 'nordwind' AND report = 502`. This is built into the one part that all programs must use. So nobody can leave it out. The answer is "not found".
3. The tenant is also the first part of every other name: files, cache entries, messages. A cache entry `report:502` without the tenant is the same mistake again.
4. A test tries it every day: log in as A, and ask for everything of B.

Inside Nordwind, there is a second question: may *this person* see the report? This is checked after the first one.

## A noisy neighbor

At 9:00, Contoso starts 100,000 runs. They all go into the same queue as the runs of the others. Nordwind's one small report is now number 100,001 and waits for two hours. In a shared house, this is the noisy neighbor.

**Each company pays for a certain amount of power**, called a capacity. For example, Nordwind can have 8 runs at the same time, and Contoso 400.

- Each company has its **own queue**. A program goes around: one run from Nordwind, one from Contoso, one from the next one, and so on. So Nordwind's report starts almost at once.
- A company that uses all of its capacity waits, also if other machines are free. (Or it may borrow free ones for a short time and gives them back. This is nicer, but harder to explain to the customer.)
- One run may only use so much memory and time. Otherwise a single bad one takes a whole machine.

And if one company is so large that it fills everything? Then it gets machines of its own. The program is the same, only the place is different. The small ones stay together.

The same idea protects against big failures. Do not put all 50,000 companies on one large system. Make 20 equal ones with 2,500 companies each, called **cells**. If a new version breaks cell 7, 95% of the customers notice nothing.

## A run, and its result

Every morning at 6:00, "Sales" is refreshed. What exactly is a run?

At 5:59, somebody at Nordwind is still changing the report. Which version runs? When the run is created, it **remembers the version**: "run 88, report 501, version 14". Everything after that uses version 14, also if it has to start again an hour later.

The run needs an hour and breaks after 40 minutes. It is started again, as **try number 2** of the same run 88. How a scheduler does this is in the case [job scheduler](../../01-common-basic-system/06-job-scheduler/README.md).

The new part is the result. The run writes a table with 50 files. Try 1 broke after file 30. Now 30 new files lie next to the 50 old ones. What does somebody see who opens the report?

He must see the **old table, complete**. So, as in an [object storage](../../01-common-basic-system/05-object-storage/01-object-storage-progressive-design-mainline.md):

1. Write the new files next to the old ones. Nobody reads them yet.
2. When all 50 are there, change **one entry**: "the table Sales is now these 50 files".

Whoever is reading the old files at this moment goes on with them. They are deleted some days later.

And one more trap. Try 1 was not really dead, only very slow. It wakes up and also wants to change the entry, with its older files. So the entry accepts only the **newest try**. Number 1 comes too late, and is refused.

### Say it in two minutes

> "Many companies share the same system. The tenant comes from the login and is part of every query and every key. This is built into one shared part, so nobody can forget it.
>
> Each company has its own queue and pays for a certain capacity. So one with 100,000 runs cannot block all the others. Very large ones get their own machines, and all are divided into cells, so that a failure does not hit everybody.
>
> A run remembers the version of what it runs. It writes its result to a new place, and changes one entry at the end. So a reader sees the old result or the new one, never half of it. Only the newest try may do that.
>
> The price: some machines stay free although somebody is waiting."
