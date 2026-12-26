# Optional: bringing back deleted posts

At 14:00, a program has a mistake and deletes one million posts. The copies of the database do the same a moment later. At 14:20, somebody notices it. We promised: back within one hour, and at most the last 5 minutes are lost.

## What we need before

1. **A full backup** every night, in another place, with another password. So the program with the mistake cannot reach it.
2. **The log of all changes** since then. It is saved there every minute.

Backup and log together can make the database of *any* moment: take the state of last night, and play the log up to 13:59:59.

At most one minute of the log is missing. So the promise of 5 minutes is kept.

## What we do at 14:20

1. **Stop the program.** Otherwise it goes on.
2. Make a **second** database with the state of 13:59:59. Do not touch the real one. People have written new posts since 14:00, and we do not want to lose these.
3. Compare: which posts are in the second one, but "deleted" in the real one, and were deleted by this program?
4. Copy only these back. Posts that people deleted themselves stay deleted.
5. The lists still have the numbers, so the posts appear again by themselves.

## Does it fit into one hour?

Playing back 10 TB takes hours, not minutes. But the posts are cut into many parts, for example 100 GB each. Many machines work at the same time, and each part needs perhaps 20 minutes.

Do not believe this sum. **Try it once a month**, with a clock. A backup that nobody has ever played back is only a hope.
