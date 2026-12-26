# Proximity Service: case review

The short answer to the [practice](02-proximity-service-review-and-practice.md).

| Question | Answer |
|---|---|
| Two normal indexes? | Each one gives a stripe around the earth. Much too many places |
| Instead? | A name for each square, and a normal index on this name |
| The border? | Ask for nine squares, then calculate the real distance |
| Size of a square? | At least the distance, with some room: 6 letters for 500 m, 5 letters for 2 km |
| Nothing found? | Say so, and offer a larger distance with larger squares |
| How much data? | 200 million × 100 bytes = 20 GB. Every machine has all of it |
