# Abuse Prevention and Rate Limiting

A dating app lets people create an account with their phone number. It sends an SMS with a code, and this costs 5 cents. In one night, a program asks for 200,000 codes. In the morning, there is a bill for 10,000 dollars, and nobody has ever typed in one of the codes.

Nobody broke into anything. Somebody used the app as it was built, only much too often, or with bad intentions. This is **abuse**, and encryption does not help against it.

1. [How much is allowed?](01-rate-limiting-dimensions-algorithms-and-quotas.md): whom to count, and how.
2. [Programs that act like people](02-bots-credential-stuffing-spam-and-fraud.md): stolen passwords, and making it harder step by step.
3. [Too much traffic, on purpose](03-edge-defence-waf-ddos-and-origin-protection.md): keep it away from your servers.
4. [When you block the wrong person, and your turn](04-enforcement-appeals-case-study-and-checklist.md)
