# Distributed Cache: design review

The short answer to the [practice](02-distributed-cache-review-and-practice.md).

| Question | Answer |
|---|---|
| How many machines? | 10 for the memory, 7 for the reads. So 10, and a copy of each |
| Key → machine? | Hash → slot → table |
| One machine more? | Only its slots move. Copy first, then change the table. Otherwise 91,000 reads per second go to the database |
| One breaks? | 100,000 reads per second for a database that can do 50,000. So a copy for each machine, and a limit in front of the database |
| The same key is missing 500 times? | One goes to the database, the others wait |
| One hot key? | Keep it in the shop's servers for one second |
