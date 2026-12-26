# Design a product search

A shop has 50 million products. Leo types "red running shoes" and wants the best ones on the first page, within half a second. Build this search.

The suggestions while he is typing are another case: [search autocomplete](../../01-common-basic-system/08-search-autocomplete/README.md).

## The numbers

| | |
|---|---|
| Products | 50 million, about 2 KB of text each |
| Searches | 5,000 per second |
| Speed | 99% within 300 ms |
| Changed products | 200 per second. A change is visible after some seconds |

## What it promises

- The products fit the words, and the best ones come first.
- Filters such as "size 44" and "below 80 euros" work.
- Searching never makes the shop's database slow.

Take 20 minutes before you read [the design](01-product-search-progressive-design-mainline.md), and answer these questions on paper:

- How do you find all products with the word "shoes" without reading 50 million texts?
- The data is cut into 10 parts. How many parts does one search ask, and which one decides how fast it is?
- The price of a product changes. How does the search learn about it, and what if it misses the news?
