# Optional: Chunking, Dedup and Block GC

## The trap with pieces of the same size

A text file has 12 letters. We cut it into pieces of four:

```text
before:   ABCD  EFGH  IJKL
```

Now somebody writes an X at the beginning:

```text
after:    XABC  DEFG  HIJK  L
```

Only one letter is new, but **all** pieces are different. For a video, this does not matter, because people seldom put something in at the front. For a large mailbox file, it does.

The help: do not cut after a fixed number of bytes. Cut **where the content says so**. For example, look at the bytes as they go by, and cut whenever a small calculation over the last 48 bytes gives a certain result. If an X is put in at the front, the first piece changes. But the next cut is at the same place in the content as before. So all the other pieces stay the same.

The pieces then have different sizes, for example 1 to 8 MB. The price is more calculating on the device. Start with fixed pieces, and change only if you see that people send too much.

## Deleting a piece

The piece `p-91c4` is in Ana's video of today, and also in the version of yesterday. When may it go? Only when **no version of any file** uses it any more.

It sounds easy: count the users, and delete it at zero. But look at this moment:

1. The cleaning program sees: nobody uses `p-91c4`.
2. Ana's laptop asks: "Do you have `p-91c4`?" The answer is yes, so it does not send it.
3. The program deletes it.
4. Ana's new version is saved, and it has a hole.

So do not delete at once:

- First write a mark: "to be deleted, since today". Delete the piece only after some days, and only if the mark is still there.
- When Ana's new version is saved, the server looks at all its pieces **once more**, in the same transaction. If a piece has a mark, take the mark away. If a piece is gone, do not save the version, but ask the laptop to send this piece again.
