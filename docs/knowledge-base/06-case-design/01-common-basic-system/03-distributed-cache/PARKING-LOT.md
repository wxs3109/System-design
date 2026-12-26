# Distributed Cache: Parking Lot

Questions that an interviewer may ask at the end.

**"The price changed in the database. What about the cache?"** First change the database, then delete the key in the cache. The next reader gets the new price. And each entry has an end time, in case the deleting fails.

**"Can we use the cache as our only store?"** No. The last changes can be lost when a machine breaks, and full memory throws things out.

**"Many entries end at the same second?"** Give each one a slightly different end time, for example 10 minutes plus up to one minute by chance.
