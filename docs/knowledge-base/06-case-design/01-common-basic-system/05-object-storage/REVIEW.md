# Object Storage: design review

The short answer to the [practice](02-object-storage-review-and-practice.md).

| Question | Answer |
|---|---|
| Replace a file? | New bytes to a new place, wait until they are safe, then change one line |
| The server dies before? | The old file is still there. Some bytes are cleaned up later |
| Three copies? | 300 PB, two disks may break |
| Cheaper? | 8 parts + 4 calculated ones: 150 PB, four disks may break |
| The price? | Reading needs 8 disks, repairing reads 8 parts |
| Old files? | A program reads everything once a month and repairs what does not fit its checksum |
