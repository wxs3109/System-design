# Your turn: a safe for wills

Take 20 minutes and a piece of paper. A website keeps people's wills. There are 200,000 documents. Some large customers are law firms, and each of them has thousands.

## Self-check

1. Name three different thieves. What helps against each of them?
2. Which keys are there, and where is each one?
3. A law firm leaves. All of its documents must be unreadable tomorrow, also in the backups. How?
4. All main keys have to be replaced, and the old ones must go away. How much data do you have to write again?
5. A programmer finds a client's name and address in the logs. What do you do today, and what do you do so that it does not happen again?

## Answers

1. Somebody listens on the way: TLS, everywhere. Somebody has the password of the database: the program encrypts the documents before it saves them. Somebody is logged in and changes the number in the address: the check "does this document belong to you?". No encryption helps there.
2. Each document has its own key. It lies next to the document, encrypted with the main key of the law firm. The main keys are in the key service and never leave it.
3. Delete the main key of this firm. For this, no plain text may be anywhere else, so look into the search, the cache and the logs.
4. Only the envelopes: 200,000 small keys of 32 bytes, about 6.4 MB. The documents stay as they are. Delete an old main key only when no envelope needs it any more, also in the backups.
5. Today: delete the lines, and find out who could see them. For the future: the logging function writes only fields from a list.
