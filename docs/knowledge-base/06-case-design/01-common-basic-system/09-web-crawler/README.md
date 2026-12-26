# Web crawler

A search engine must know what is on the web. A **crawler** is the program that collects the pages: it loads a page, finds the links on it, loads those pages, and so on. This is one page about the hard part. You do not need to practice this case.

**The task:** 1 billion pages per month. That is about 400 pages per second. For computers this is not much. The hard part is to be **polite**.

## Do not break the pages that you visit

A small bakery has a website with 5,000 pages. The crawler finds the first page, and on it 200 links to other pages of the same bakery. If it now loads all of them at once, the small server of the bakery breaks. The owner blocks the crawler, and rightly so.

So there is not one queue of addresses, but **one queue for each website**. A website is asked once, and then again after two seconds at the earliest. In these two seconds, the crawler visits other websites. With thousands of websites at the same time, it still gets 400 pages per second.

```text
bakery.example:   /bread   /cakes   /contact      next visit: 17:02:32
news.example:     /today   /sports                next visit: 17:02:31
```

All addresses of one website belong to the same machine, chosen by a hash of the name. So this machine alone knows when the last visit was. Before the first visit, it reads the file `robots.txt`. There the owner says which pages it may not load.

## Do not do the same work twice

- **The same address** is found thousands of times. Before an address goes into the queue, look into a table of known ones.
- **The same page under different addresses.** Calculate a checksum of the text and compare.
- **Pages without an end.** A calendar has a link "next month", for ever. So limit how many pages one website may have.

A page that changes every day is visited again every day. One that has not changed for a year is visited once per month.

**What to remember:** one queue for each website, and all of one website on one machine.
