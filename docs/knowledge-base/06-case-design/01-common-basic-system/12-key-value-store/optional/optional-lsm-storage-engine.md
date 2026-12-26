# Optional: LSM storage engine

How does one machine save 20,000 small changes per second? If each change looked for its place on the disk, the disk would jump around all the time. So a machine never changes old files. It only writes **new** ones. This is called an LSM tree.

## Writing

1. Write the change at the end of the **log**. This is for the case that the machine restarts.
2. Put it into a sorted table in **memory**.
3. When this table has 256 MB, write it to disk as one sorted file. The file is never changed again. Now this part of the log can go.

## Reading

`cart:mia` can be in the memory or in one of the files. Look from new to old: the first one that you find is the newest.

With ten files, that could be ten looks at the disk. So each file has a small helper in memory, a **Bloom filter**. It answers "Is `cart:mia` in this file?" with "surely not" or "perhaps". With "surely not", skip the file. It is wrong for about one file in a hundred, and then we look once for nothing. So most reads need only one look at the disk.

## Cleaning up

Mia changed her cart 20 times. So 20 versions lie in several files. In the background, a program takes some files and makes one new file, without the versions that are too old.

This cleaning needs the disk, too. For each 1 GB that comes in, perhaps 10 GB are written in the end. If the cleaning is too slow, there are more and more files, and reading becomes slow. So this is a number to watch.

## When not

A normal database often uses a **B-tree** instead. It changes the data in place. It is very good for reading, and needs more random writing. For a store with as many writes as reads, the LSM tree fits better.
