# Large objects and object storage

A language school lets its teachers upload videos. One video is 500 MB. There are 10,000 of them, so 5 TB. All the other data of the school, such as students and bookings, is 20 GB.

Put the videos into the database, and it grows from 20 GB to about 5 TB. Every full backup copies all the videos again, although a video never changes. And while a student watches, the database sends bytes for minutes instead of answering queries.

So split each video in two:

| | The information *about* the video | The video itself |
|---|---|---|
| Contents | Title, teacher, length, state, address of the file | 500 MB of bytes |
| Size | 1 KB | 500 MB |
| You ask | "All videos of this teacher, newest first" | "Give me this file, bytes 90 to 100 million" |
| Place | Database | Object storage |

**Object storage,** such as Amazon S3, keeps files under a name, the **key**. It is cheap, it grows without your help, and it can send a part of a file. It does not know teachers or titles. So everything that you want to find by goes into the database.

## When a database blob makes sense

A signature under a contract is 5 KB, and it must be saved together with the contract, or not at all. Leave it in the database row. Two places are only worth it if the files are large or many.

## Object storage capabilities to verify

The videos should not pass through your application servers. 200 students who watch at 5 Mbit/s need 1 Gbit/s, and your servers would do nothing but carry bytes. So let the phone talk to the object storage directly:

1. The phone asks your server: "May I watch video 42?"
2. The server checks the student's booking. Then it creates a **signed URL**: an address that works only for this file, and only for ten minutes.
3. The phone loads the video from the object storage with this address.

The same works for uploads. Your server decides *who may*, and the storage moves the bytes.

A signed URL is like a key that you hand out. Whoever has it can use it until it expires. So keep the time short, and never save the URL in the database. Save the key of the file.

## Immutable object versions

A teacher uploads a better version of video 42. It is tempting to write it over the old file. But the upload takes three minutes. What does a student see who is watching now? And if the new file is broken, the old one is gone.

So never overwrite. Give the new file a new key:

```text
videos/42/v1.mp4
videos/42/v2.mp4
```

The database row says which one is valid. When `v2` is complete, change this one field from `v1` to `v2`. Students who have started keep `v1`, and new ones get `v2`. If something is wrong with it, change the field back.

## Upload completion versus publication

An upload touches two systems, and no transaction covers both. So go through states:

1. Save a row with the state `PENDING` and the key of the future file.
2. The phone uploads the file.
3. The server checks that the file is there and has the right size and checksum.
4. It sets the state to `READY`. Only `READY` videos are shown.

Now look at the ways to fail. If the phone gives up in step 2, there is a `PENDING` row without a file. Nobody sees it. If the server stops before step 4, there is a file that nobody sees. Neither harms a student. A job that runs every night finds rows that have been `PENDING` for more than a day. It finishes them if the file is good, or else it deletes both.

The other order would be worse: a row that says `READY` first, and then no file.

## Lifecycle and deletion

A teacher deletes video 42. Do it in two steps:

1. **At once:** set the state to `DELETING`. Nobody gets a new signed URL. The old ones end after ten minutes at the latest.
2. **Later:** a job deletes `v1`, `v2`, the small preview pictures and the copies in the [CDN](../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md). Then it sets the state to `DELETED`.

If you deleted the row first, you would lose the list of what to delete. Forgotten files stay, and you pay for them.

Old files can also become cheaper. Videos that nobody has watched for a year can move to a cheaper class of storage, where it may take hours to get them back. So first ask who would have to wait.

## Syncing large files: blocks, manifests and a change log

An architect edits a building model of 38 MB on an office PC and on a laptop. Each small change would send 38 MB again. Three ideas make it better.

### Blocks and a manifest

Cut the file into blocks of 8 MB, and name each block by a hash of its content. Equal content has an equal name. The file is then a list of names, the **manifest**:

```text
version 3 = [h1, h2, h3, h4, h5]
version 4 = [h1, h2, h9, h4, h5]      one change, in the third block
```

The PC sends the new list and asks: "Which of these blocks do you not have?" The answer is `h9`. So it uploads 8 MB instead of 38. If the connection breaks, it asks again and sends only what is still missing. When all the blocks are there, the server makes the new list valid. Versions share blocks, so if you delete version 3, keep the four that version 4 still uses.

### A change log lets a device catch up

The laptop was off for a day. What has changed? Comparing all files would be slow. So the server keeps a numbered list of changes:

| Position | Change |
|---|---|
| 41 | `model.bin` is now version 3 |
| 42 | `notes.txt` was deleted |
| 43 | `model.bin` is now version 4 |

The laptop remembers that it has read up to 41. It asks for everything after 41, applies 42 and 43, and then remembers 43. This is the [cursor](../../02-core-concepts/10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md) that you know.

### Two offline edits are a conflict

Both devices start from version 3 and edit without a connection. The PC comes first and creates version 4. Then the laptop says: "Here is a new version, made from version 3." The server sees that version 3 is not the newest any more, and refuses.

It cannot merge two building models. And if it simply took the later one, somebody's work would disappear without a word. So the laptop saves its edit as a second file, "model (laptop copy)", and the architect decides.
