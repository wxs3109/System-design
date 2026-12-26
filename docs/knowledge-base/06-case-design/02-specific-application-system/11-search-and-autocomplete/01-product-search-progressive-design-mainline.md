# Product search: progressive design

## The index at the end of a book

How do you find the word "shoes" in a book of 800 pages? You do not read the book. You look at the **index** at the end: "shoes: pages 12, 57, 301".

We do the same with the products. For each word, we save a list of products:

| word | products |
|---|---|
| red | 7, 12, 31, 88, … |
| running | 12, 31, 45, … |
| shoes | 5, 12, 31, 90, … |

This is called an **inverted index**. "red running shoes" means: take the three lists and keep the numbers that are in all of them: 12 and 31. The lists are sorted, so this is quick.

Before saving, we make the words simple: small letters, and "shoe" for "shoes". The same is done with Leo's words. Otherwise "Shoes" would not find "shoe".

Then the results need an order. A product gets more points if the word is in its *name* and not only in the description, if the word is rare ("running" says more than "red"), and if many people buy it.

We do not build this index ourselves. There are ready systems, such as Elasticsearch. In an interview, it is important that you can say what they do inside.

## Ten parts, and the slowest decides

50 million products of 2 KB are 100 GB, and the index is about as large. One search has to go through long lists. So we cut the products into **10 parts**. Each part has 5 million products and its own small index.

A search now goes to **all** 10 parts, because the best shoes can be anywhere. Each part gives its best 20. We put these 200 together and take the best 20.

This has a price. Suppose each part is slow for 1 of 100 answers, independently of the others. With one part, 1% of the searches are slow. With ten parts, one of them is slow in **almost 10%** of the searches (1 − 0.99¹⁰).

- Each part has 3 copies. If one does not answer after 100 ms, ask another copy, and take the first answer.
- If a part still does not answer after 250 ms, show the results of the other nine. Leo will hardly notice it.

So do not cut into more parts than you need. With 100 parts, 63% of the searches would be slow.

And page 500 of the results? Each part would have to give its best 10,000. Nobody reads that. So we allow only the first 50 pages.

## The search is only a copy

The price of product 12 goes down from 90 to 70 euros. The shop's database knows it. The index does not.

The database has the truth, and the index is a copy that is made from it. So each change goes there as an event, through an [outbox](../../../05-general-design-patterns/03-reliable-event-publishing-path/README.md) and a queue. After some seconds, the search knows the new price, too.

- **Events in the wrong order:** first 70, then the old 90. Each event carries the version of the product. The index takes only a newer version.
- **An event is lost:** every night, a program compares and sends what is missing.
- **On the product page and at the checkout**, the price comes from the database, never from the index.

**When the index itself must change.** We want to treat words in a new way, for example "sneaker" and "running shoe" as the same. Then all 50 million products must be read again. This takes hours. Do not do it in the index that people are using:

1. Make a second index, `products-2`, next to the first one. New changes go to both.
2. Fill it with all products.
3. Try some hundred typical searches in both, and compare.
4. Change over: the name `products` now points to `products-2`. This takes a second. If something is wrong, point it back.

### Say it in two minutes

> "For each word, an index has the list of products. A search takes the lists of its words and keeps what is in all of them. Then the results get points and are sorted.
>
> The products are cut into ten parts, and each search asks all of them. The slowest one decides, so I ask a second copy after 100 ms, and leave a part out after 250 ms.
>
> The index is only a copy of the shop's database. Changes come as events with a version, and a program compares every night. For big changes, I make a second index and then change over.
>
> The price: the search is some seconds behind. So the checkout asks the database."
