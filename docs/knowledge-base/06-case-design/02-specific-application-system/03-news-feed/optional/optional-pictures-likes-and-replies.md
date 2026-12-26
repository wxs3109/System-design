# Optional: pictures, likes and replies

The feed works with text. Now Mia wants to add a picture, Ben wants to like it, and Ana wants to answer.

## Pictures

A picture has 3 MB, and a post has 300 bytes. Do not put them in the same place. The app sends the picture to [object storage](../../../../03-data-and-storage/06-large-object-and-object-storage/README.md) first. A program makes a small and a medium copy. The post contains only the address, and a CDN brings the pictures to the people.

Show the post only when the pictures are ready. Otherwise people see an empty frame.

## Likes

Luna's post gets 2 million likes in an hour. That is about 560 per second, all for one number.

There are two questions, and they are different:

- **"Did Ben like it?"** This must be right. Save one row for each person and post. It can exist only once, so two clicks are one like.
- **"How many likes?"** Nobody counts whether it is 2,013,407 or 2,013,500. So do not change the number with each like. A program counts the new rows every few seconds and adds them.

## Replies

A reply is also a post, with the number of the post that it answers. "Show all replies to 9001" needs an index on this number.

Does a reply go into the lists of all of Ana's followers? Usually not. They would see half a conversation. So decide for each kind of post: who should get it into the list? The rest of the design stays the same.
