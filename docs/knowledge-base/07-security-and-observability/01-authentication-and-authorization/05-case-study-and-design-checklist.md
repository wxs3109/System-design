# Your turn: who gets into the documents?

Take 20 minutes and a piece of paper. A company sells a website for contracts. Its customers are other companies.

- The customers' employees use the website in a browser.
- A customer's own program downloads its new contracts every night.
- The support sometimes has to look into a customer's contracts.
- When somebody leaves a customer's company, he must not be able to get in any more, after 10 minutes at the latest.

## Self-check

1. An employee logs in. Who checks his password? What does the browser keep afterwards?
2. An employee of customer A asks for contract 900 of customer B. Where is this stopped?
3. How does the program of the customer log in at night?
4. Somebody leaves at 12:00. What happens until 12:10?
5. What does the support get, and what is written down?

## Answers

1. The login of his *own company* checks it ("log in with your company"). Our site gets an ID token and makes a session. The browser keeps only a cookie with a random number, `HttpOnly`.
2. In the contract service. The query contains the company from the session. So contract 900 is "not found".
3. With its own identity, not with the one of a person. It gets a token that can only read contracts, only of this company, and is valid for an hour.
4. His company closes his account at 12:00. New logins fail. But our session is still there! So either his company tells our site at once, and we delete the session. Or our site asks his company every 10 minutes whether he is still there. Do both, because a message can get lost.
5. Access to one customer, for one hour, with the number of the case. The customer can see it in the audit log.

If you had question 4, you understood the most difficult part: **closing the account is not the same as ending the session.**
