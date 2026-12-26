# When should the phone ring?

Omar is on duty this week. If something breaks at night, his phone rings. In the first night, it rang 14 times. Twelve times, there was nothing to do. In the third night, he turned the sound off.

## Worth waking somebody up

This is the most frequent mistake: **too many alarms**. Whoever gets twelve false ones will miss the thirteenth. So ask two questions about each alarm:

1. Is somebody **being harmed now**, or will he be very soon?
2. Can Omar **do something** about it, now, at night?

If both are "yes", call him. Otherwise, it is a message for tomorrow morning, or a number on a chart, or nothing at all.

| What happened | Call? |
|---|---|
| A freezer has had −9 °C for 10 minutes. The meat will go bad | Yes |
| The processor of a server is at 92% | No. Is anybody suffering from it? |
| One of three machines broke, the other two go on | No. Tomorrow |
| The disk will be full in 5 hours | Yes, because at 07:00 it is too late |
| The disk will be full in 3 weeks | No. A task for this week |

The second line is interesting. A busy processor is a possible **cause**. Slow answers are a **symptom**: something that people feel. Alarm on the symptom! There are a hundred possible causes, and you will never think of all of them. But they all end in a few symptoms: slow, broken, wrong, too old. The causes are for the charts that Omar looks at *after* the call.

For a website, the [speed of the error budget](../05-sli-slo-and-sla/03-burn-rate-alerts-case-study-and-checklist.md) is a good symptom.

## From a sample to an alert

How does a temperature become a phone call? Every 20 seconds, the freezer sends a number. A program looks at it every minute. The rule is: **warmer than −15 °C, for 10 minutes**.

| Time | Temperature | State |
|---|---|---|
| 02:00 | −18 | Everything is fine |
| 02:01 | −14 | *Waiting*. The clock begins |
| 02:06 | −16 | Fine again. The clock goes back to 0 |
| 02:09 | −13 | *Waiting*. A new clock |
| 02:19 | −12 | **10 minutes: call** |
| 02:31 | −17 | "It is over" |

At 02:01, somebody had only opened the door. Because of the "10 minutes", Omar slept on.

But the 10 minutes also cost something: a real problem is seen 10 minutes later. For meat, this is fine. For a gas alarm, it would not be.

Three things that are often forgotten:

- **No number is not a good number.** If the freezer has lost its power, it sends nothing. So "nothing for 5 minutes" is an alarm of its own.
- **One reason, one call.** When the power fails in the whole hall, 60 freezers get warm. Omar needs one call, "60 freezers in hall 2", and not 60.
- **Who watches the watchman?** If the alarm program itself is dead, it is wonderfully quiet. So it reports to another, very simple service every minute, "I am alive". If this stops, the other one calls.

And once a month, look at the list of all calls. For each one: what did Omar do? If the answer is "nothing", change the rule or delete it.
