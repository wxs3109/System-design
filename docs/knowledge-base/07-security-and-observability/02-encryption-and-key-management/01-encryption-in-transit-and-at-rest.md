# On the way and on the disk

Doctor Ruiz sends a letter about a patient to the website of her office. The letter is in danger in two places: on the way, and where it lies afterwards.

## On the way

She is sitting in a café and uses its Wi-Fi. Without protection, somebody in the same network could read the letter, and even change it.

`https` helps against this. The browser and the server use **TLS**. It does three things:

- Nobody on the way can **read** the letter.
- Nobody can **change** it without being noticed.
- The browser checks that it is talking to **the right server**. The server shows a certificate, and the certificate is signed by an office that the browser trusts.

The third one is often forgotten. Without it, she would have a perfectly secret talk, with the thief.

It is easy to have today, so use it everywhere. But look *where it ends*. Often, the load balancer opens the encryption, and from there the letter travels in plain text to the server. Inside your own network, too, somebody could listen. So encrypt this piece as well.

## On the disk

The letter is on a disk now. The provider of the disk says: "All disks are encrypted." Good. What does it protect from?

Somebody carries the disk out of the building: he sees only noise. But for a running database, the disk is *open*, because it has to work with the data. So it gives the plain text to everybody who may ask it. Look at three thieves:

| The thief | Is the disk encryption of any use? |
|---|---|
| steals the disk or an old backup disk | Yes |
| has the password of the database | **No.** The database opens it for him |
| finds a mistake in the program and sees other people's letters | **No** |

So it is right to switch it on, it costs almost nothing. But it does not help against the second and the third one.

Against the second one, there is something stronger: the **program** encrypts the letter *before* it goes into the database. Then the database, its administrators and its backups have only noise. The price: the database cannot search in it any more. "All letters with the word *heart*" is no longer possible. So do it only for the few fields that are really sensitive.

And against the third one, no encryption helps. There, only the question "[does this belong to you?](../01-authentication-and-authorization/04-authorization-models-tenant-isolation-and-audit.md)" helps.
