# Optional: Cron scheduling semantics

"Every day at 06:00" sounds clear. Three questions show that it is not. Ask the customer when the job is made, not when it goes wrong.

## Which 06:00?

06:00 in Lisbon is not the same moment in winter and in summer. So save the time **and the place**: "06:00, Lisbon". Calculate the exact moment for each day.

Two nights in the year are special:

- In spring, the clock jumps from 01:00 to 02:00. A job at 01:30 has no moment on this day. Common choices: start it at 02:00, or skip this day.
- In autumn, 01:30 happens twice. Usually, the job should run only once.

## The last one is still running

A job copies files every 10 minutes. Today, one copy takes 25 minutes. What happens when the next one is due?

| Choice | Good for |
|---|---|
| Skip the new one | Copying files: the next copy brings everything anyway |
| Wait, and then start | Invoices: each one must be done, in the right order |
| Run both together | Jobs that have nothing to do with each other |

If nobody chose, "skip" is the safest beginning. A slow job then cannot fill all the workers with copies of itself.

## We were down for two hours

The mail for 06:00 was not sent. It is 08:00 now. Send it? For news, probably yes. For "good morning, breakfast is ready", no. So a job can have a rule: "not later than 60 minutes".
