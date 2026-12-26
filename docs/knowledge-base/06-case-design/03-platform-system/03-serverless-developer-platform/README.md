# A platform that runs your code

You write a small function, `resize_picture`, and give it to the platform. You do not think about machines. If nobody calls it, you pay nothing. And if many people call it, the platform can run up to 1,000 calls at the same time. This is one page about the hard part. You do not need to practice this case.

## The first call is slow

Nobody has called the function for an hour, so it is not running anywhere. Now a call comes. The platform has to

1. find a machine with free space,
2. load your code to it,
3. start a closed box for it, so that it cannot see the code of other people,
4. start your program.

This takes from half a second up to some seconds, and only then the real work begins. It is called a **cold start**. The next call is quick, because the box is still there.

What helps?

- **Keep the box for some minutes** after the last call. Most calls then find a warm one.
- **Have some boxes ready** that are started but still empty. Then only the code has to be loaded.
- For a function that must always be quick, the customer pays for one box that is always on.

## How many boxes?

One call takes 200 ms, so one box can do 5 calls per second. For 1,000 calls per second, 200 boxes are needed. The platform looks at the number of calls that are running or waiting, and starts or stops boxes.

But careful: your database can take 100 connections. If the platform starts 1,000 boxes, all of them connect to it, and it breaks. So there is a **limit for each function**. What is over it waits in a queue, or gets an error.

**What to remember:** you pay nothing while nobody calls. The price for it is a slow first call.
