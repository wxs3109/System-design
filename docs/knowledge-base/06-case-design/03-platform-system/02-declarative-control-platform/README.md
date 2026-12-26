# A platform that keeps things as you want them

You tell the platform: "I want 3 copies of my program." You do not say how. The platform starts them. When one breaks at night, it starts a new one without asking you. Kubernetes works like this. This is one page about the idea. You do not need to practice this case.

## What you want, and what there is

A usual program gets **orders**: "Start one more copy." If this order gets lost, or arrives twice, the number is wrong for ever.

Here you save a **wish**, and the platform compares it with the world:

| | |
|---|---|
| Wish | `web`: 3 copies |
| There is | 2 copies |
| So | start 1 |

A small program, the **controller**, does this again and again:

```text
for ever:
    wish = read what is wanted
    real = look at what there is
    if they are different: take ONE step in the right direction
```

What is so good about it?

- **It does not matter why there is a difference.** A machine broke, somebody changed the wish, a copy was deleted by mistake: it is always the same program that repairs it.
- **The controller remembers nothing.** If it breaks, a new one starts, looks at both, and goes on.
- **A lost message does no harm.** Messages only make it look sooner. It also looks every few minutes without any message.

One thing must be right: before it starts copy 3, it must know that it did not start one a second ago that is not visible yet. So the new copy gets a fixed name, `web-3`. Trying to start `web-3` twice gives only one.

## "Saved" does not mean "done"

You send the wish and get "OK". This means only that the *wish* is saved. The three copies are running perhaps a minute later, or never, because there is no free machine. So the platform also writes down the **state**: "2 of 3 are running. Reason: no free machine." Wait for this, and not for the "OK".

And who is allowed to change something? If two controllers have different ideas about the same thing, one starts copies and the other one stops them, for ever. So each field has only one owner.

**What to remember:** save the wish, not the order, and compare again and again.
