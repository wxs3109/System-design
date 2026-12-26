# Design Object Storage

People save pictures, videos and backups: files that are written once and then only read. Build a store like Amazon S3: `PUT cat.jpg`, `GET cat.jpg`, `DELETE cat.jpg`.

You know from [stage 3](../../../03-data-and-storage/06-large-object-and-object-storage/README.md) how to *use* such a store. Here you look inside. Two ideas are important: when is a file really "saved", and how do you keep a very large amount safe without paying three times for it.

## The numbers

| | |
|---|---|
| All files together | 100 PB (100,000 TB) |
| Size of one file | from 1 KB up to 5 TB |
| Broken disks | about 2 of 100 every year |
| Lost files | as close to zero as we can get |

## What it promises

- After "saved", the file is safe, even if a whole building burns down.
- A reader gets the whole file or nothing, never half of it.
- After a file was replaced, everybody gets the new one.

Take 20 minutes and [try it yourself](02-object-storage-review-and-practice.md). Then read [the design](01-object-storage-progressive-design-mainline.md).
