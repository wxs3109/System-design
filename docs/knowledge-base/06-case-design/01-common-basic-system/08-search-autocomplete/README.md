# Design Search Autocomplete

Mia types `piz` into the search field of a recipe site. Before she types the next letter, she sees ten suggestions: *pizza dough*, *pizza sauce*, and so on. Build the part that finds these suggestions.

## The numbers

| | |
|---|---|
| Searches per day | 100 million |
| Requests at the busiest time | 50,000 per second |
| Different searches worth suggesting | 10 million |
| Speed | 99% within 50 ms in our servers |

## What it promises

- Ten suggestions, the most popular first.
- What suddenly becomes popular is there within an hour.
- Words that must not appear are gone within a minute.

Take 20 minutes and [try it yourself](02-search-autocomplete-review-and-practice.md). Then read [the design](01-search-autocomplete-the-main-line-of-progressive-design.md).
