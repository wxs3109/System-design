# Sessions and tokens

Mia logs in to her photo site with her password. One second later, she clicks on an album. This is a new request, and HTTP remembers nothing. How does the site know that it is still Mia? She cannot type her password on every click.

## A session on the server

After the login, the server makes a long random number and saves it:

| session | user | valid until |
|---|---|---|
| `f83a…c1` | mia | tomorrow, 09:00 |

The browser gets the number as a **cookie** and sends it with every request. The server looks into the table: "`f83a…c1`, this is Mia."

The number says nothing about Mia. It only has to be impossible to guess, so 128 random bits.

**Logging out is easy.** Delete the row, and the number is worth nothing. If somebody has stolen Mia's phone, delete all of her rows.

**The price** is one look into the table for every request. All servers must be able to reach it, so it often lies in Redis. With 20,000 requests per second, this is a normal load.

Two settings of the cookie are important:

- `HttpOnly`: a script in the page cannot read it. So a bad script cannot steal it.
- `SameSite=Lax`: when another website sends a form (a `POST`) to our site, the cookie does not go with it. So nobody can delete Mia's album in her name. A normal link still brings the cookie, so a link must never delete anything.

For a normal website, this is a good choice. Do not look for something more modern without a reason.

## Self-contained tokens (JWT)

Now the site has 40 services and not one. Each of them has to know who is asking. If each one looks into the session table, a single click makes 40 looks.

Another way: the login service writes the answer into the token itself, and **signs** it.

```text
{ "sub": "mia", "aud": "photos", "exp": 09:10 }  + signature
```

The login service signs with a private key that only it has. All others have the public key. With it, they can check that the text is real and unchanged, and they need no network for that. If Ben changes `mia` to `ben`, the signature does not fit any more.

Each service checks three things: Is the **signature** right? Is the token made **for me** (`aud`)? Is it still **valid** (`exp`)?

One warning: signed does not mean secret. Everybody who has the token can read it. So no private things inside.

## Taking a token back

Mia's phone is stolen at 09:02. She changes her password. But the thief has a token that is valid until 09:10. No service asks anywhere, so all of them accept it for eight more minutes.

This is the price of the token, and the solution is a mixture of both:

- The **access token** is valid for only 10 minutes. It is what the services check.
- The **refresh token** is valid for 30 days. It is good for one thing only: to get a new access token from the login service. And the login service has it in a table, like a session.

When Mia reports the theft, we delete the row of the refresh token. The thief can go on until 09:10, and then it is over.

| | Session | Signed token + refresh token |
|---|---|---|
| Each request | One look into a table | Only calculation |
| Logging out | At once | After at most 10 minutes |
| Good for | A website | Many services, mobile apps |

If 10 minutes are too long, for example for sending money, that one service asks the login service again.

And do not write into the token what changes often. If it says `"role": "admin"`, Mia stays an admin until it ends.
