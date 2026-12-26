# Letting another app in: OAuth

Mia wants to print her holiday photos. The website of a print shop offers: "Get your photos directly from your album." The shop needs access to her photos. How?

## Not with her password

The simple idea: Mia types her photo password into the print shop. This is bad in three ways. The shop could do *everything*, also delete her photos. It could do it *for ever*. And to take it back, Mia would have to change her password.

What she wants to say is: "This shop may **read** my photos, **for one hour**." This is what OAuth is for. It goes like this:

```mermaid
sequenceDiagram
    participant M as Mia's browser
    participant S as Print shop
    participant A as Login of the photo site
    M->>S: "Print my photos"
    S->>M: Go to the login of your photo site
    M->>A: Logs in there. "May the shop read your photos?" Yes
    A->>M: Go back to the shop, with this code
    M->>S: Here is the code
    S->>A: The code, please give me a token
    A->>S: Token: read photos, 1 hour
```

Mia types her password only on her own photo site. The shop gets a token that can read photos and nothing else. In her settings, she can remove the shop at any time.

"Read photos" is called a **scope**. It says what the *shop* may do. It does not give more than Mia has herself: with her "yes", the shop cannot read Ben's photos.

## Why a code first, and not the token?

The way back goes through Mia's browser. Addresses in a browser are seen in many places: in the history, in log files, and on a phone sometimes by another app. If the token were in the address, it could be stolen there.

So only a **code** goes this way. It works once and for about a minute. The shop's server gives it to the login directly, without the browser, and gets the token.

But could a thief not use the stolen code? For this, there is one more small trick, called **PKCE**:

1. Before it begins, the shop makes a secret random number, for example `k9…x2`. It sends only the *hash* of it along with the first step.
2. When it brings the code, it must also show the number itself.
3. The login calculates the hash and compares.

A thief has only the code. He has never seen the number, and it cannot be calculated from the hash. So the code is useless for him.

This is especially important for mobile apps and web pages. They cannot keep a fixed password of their own, because everybody can look into them.

In addition, the login sends the code only to an address that the shop has registered before. It must be exactly the same.

## Log in with Google

"Log in with Google" uses the same way, but asks for something else. The shop does not want Mia's photos from Google. It only wants to know: *who is she?*

For this, **OpenID Connect** adds a second token:

| Token | For whom | Says |
|---|---|---|
| Access token | The service with the data, here Google | "Whoever has this may read the name and e-mail address" |
| ID token | The print shop | "This is Mia, she logged in at 09:00" |

Do not mix them up. An access token says nothing safe about who is sitting at the computer.

The shop saves Mia's *number* at Google, not her e-mail address. An address can change, and one day it may belong to somebody else.

Companies like this very much. If Nordwind's employees log in to our site with the login of Nordwind, and somebody leaves, Nordwind closes one account. New logins to our site then stop as well.
