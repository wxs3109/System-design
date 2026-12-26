# Object Storage: Parking Lot

Questions that an interviewer may ask at the end.

**"What if somebody deletes a file by mistake?"** Many copies do not help, all of them are deleted. Keep the old line in the list for some weeks, "deleted on Monday", and the bytes as well. Then one can bring it back.

**"List all files that begin with `2026/`?"** The list is sorted by name, so these files lie next to each other. This is why the list is cut into ranges of names, and not by a hash.

**"Many millions of tiny files?"** Put many of them together into one block of 64 MB, and write into the list where each one begins.
