# Key-Value Store: Parking Lot

Questions that an interviewer may ask at the end. A short answer is enough.

**"Can I say: save this only if nobody changed it?"** Not safely with this design, because two sides can both say yes. For such keys, each partition needs one leader, and the copies must agree on it. Then some requests fail while a new leader is chosen.

**"A second region?"** Copy the changes there in the background. The other region is always a little behind, and conflicts happen more often. The rules for two versions are the same.

**"Can we also search, for example all carts with shoes?"** Not here. Send all changes to a search system.

**"Values that end by themselves, such as sessions?"** Save the end time with the value. After this time, `GET` says "not found". The space is freed later, when files are put together.

**"Do we need backups with three copies?"** Yes. If a program deletes the wrong keys, all three copies delete them.
