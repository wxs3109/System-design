# Search Autocomplete: case review

The short answer to the [practice](02-search-autocomplete-review-and-practice.md).

| Question | Answer |
|---|---|
| Fast for `p`? | The ten best for each beginning are prepared |
| How large? | 60 million beginnings × 250 bytes = 15 GB. Every machine has all of it |
| Five letters in a second? | Ask only after a pause of 100 ms. Short beginnings come from the CDN |
| Late answers? | Show them only if they fit what is in the field now |
| New today? | A small list from the last hour, put together with the large one |
| Must go? | A list of forbidden words, checked before each answer. Old answers in the CDN and the browser end after 30 seconds together |
