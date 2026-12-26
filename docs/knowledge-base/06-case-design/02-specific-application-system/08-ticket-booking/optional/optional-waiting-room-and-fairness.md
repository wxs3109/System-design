# Optional: Waiting Room and Fairness

Who may go in first? There are two ideas:

- **First come, first served.** It sounds fair. But ten million people come in the same second. Who is first? The one with the fastest internet, or a program.
- **Random.** Everybody who came before 10:00 has the same chance. Whoever comes later stands at the end.

For a big sale, take the random way, and say so on the page. Then nobody has to press "reload" at 10:00:00.

## How to give out ten million places

People come during the hour before 10:00, so that is only about 2,800 per second. Each one gets a random number, signed by us and tied to the account. At 10:00, the sale begins with the smallest numbers.

The page asks every 30 seconds: "Up to which number may we come in?" That is 333,000 questions per second. But the answer is **the same for everybody**, for example "up to 0.0312". So a CDN keeps it for ten seconds, and our servers are asked only a few times.

## How fast to open the door

Start slowly, with 500 people per minute, and look at the shop. If orders are quick, open more. If they get slow, open less.

Not everybody comes who is called. Some have gone away. If only 60% come, call more: to get 2,000 people, call 3,300. The pass is for one account and for 15 minutes. Then it is over, and the place is free for others.

## When everything is sold

After about half an hour, most seats are sold. But 9.9 million people are still waiting. Tell them at once: "Nearly sold out. Some seats may come back in the next ten minutes." Seats that were not paid come back in small numbers. People can wait for them, but they know what they are waiting for.
