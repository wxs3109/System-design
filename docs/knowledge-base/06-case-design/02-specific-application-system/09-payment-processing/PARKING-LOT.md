# Payment Processing: Parking Lot

Questions that an interviewer may ask at the end. A short answer is enough.

**"What if you have 100 times more payments?"** Cut the payments by their number. Then the lines of a payment stay together. The total of a very big shop is changed too often in one row. So add up its lines every few seconds instead of with each payment.

**"How do you find stolen cards?"** Before calling the company, ask a service: "Is this unusual?" It has a very short time, for example 100 ms. If it does not answer, small amounts go on, and large ones wait.

**"Who may see and change what?"** Nobody changes lines. Paying back by hand needs two people. And everything that a person does is written down.

**"Paying every month, for example for music?"** A program makes a new payment for each month, with a number that contains the month: `music-mia-2026-03`. So even if the program runs twice, there is only one payment.
