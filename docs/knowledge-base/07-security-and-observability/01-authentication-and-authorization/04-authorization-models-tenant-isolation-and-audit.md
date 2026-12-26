# Who may do what

Mia is logged in, and her token is real. She opens `/albums/70`, which is hers. Then she changes the address to `/albums/71`. This is Ben's private album. What happens?

## Logged in is not enough

In a surprising number of systems, she sees it. The program checked "is she logged in?", and then loaded album 71. It forgot the second question: **does it belong to her?**

This is one of the most frequent security mistakes in web services. The gateway cannot help. It can see that the token is real, but it does not know whose album 71 is. Only the album service knows. So the check belongs **where the data is**:

```text
album = load(71)
if album.owner != user from the token:  answer 404 "not found"
```

Why "not found" and not "forbidden"? "Forbidden" would tell her that album 71 exists.

If the customers are companies, put the company into the query itself:

```sql
SELECT * FROM albums WHERE company = :company_from_token AND id = 71
```

Then a wrong number simply finds nothing. The company always comes from the token, never from the request, because Mia can write what she wants into the request. How to make sure that nobody forgets this is a part of the [multi-tenant platform](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/00-multi-tenant-platform-in-three-pages.md).

And test it: log in as A, and ask for the things of B. The answer must always be "not found".

## Roles and sharing

"Only the owner" is not enough for long. There are two more kinds of rules, and most systems need both.

**Roles: what somebody is.** In a company, there are three kinds of people:

| | read | change | delete | pay the bill |
|---|---|---|---|---|
| Viewer | yes | – | – | – |
| Editor | yes | yes | – | – |
| Admin | yes | yes | yes | yes |

This is easy to understand and to check. (It is called RBAC.) But here, a role is the same for all albums. "Mia may change *this* album and only look at *that* one" cannot be said with it. If you try, you get roles like `editor-of-album-70`, and soon there are thousands.

**Relations: what somebody has to do with this thing.** Mia shares album 70 with her family:

```text
family   may read       album 70
mia      is owner of    album 70
ben      is member of   family
```

May Ben read album 70? Ben → family → album 70: yes. (Google Drive works like this. It is called ReBAC.)

So use roles for *functions*, such as "may see the bills", and relations for *things*, such as albums and documents.

What if Mia takes Ben out of the family? Many services remember such answers for a short time, to be faster. Then Ben can still see the album for as long as they remember. So say a number: "at most 30 seconds".

## As little as possible, and write it down

Lena works for the support of the photo site. Mia writes: "My album is broken." Lena has to look into it. So should the support be able to see all albums, always? Then one stolen support account opens the photos of all customers.

Better: Lena asks for access **to this album, for one hour, because of case 881**. After the hour, it ends by itself. The normal state is "nothing", and each permission is an exception with a reason. This is called **least privilege**. It is the same for programs: the one that makes small pictures needs to read pictures, and nothing else.

And everything is written down:

| when | who | did what | with what | allowed? | why |
|---|---|---|---|---|---|
| 14:02 | lena | read | album 70 | yes | case 881 |
| 14:03 | lena | read | album 71 | **no** | – |

This is an **audit log**. It is not the same as the normal log of a program:

- Nobody can change or delete it, not even an administrator.
- It is kept for a long time, often for years.
- Also what was *refused* is in it. A hundred refusals in a minute mean that somebody is trying something.

For very sensitive actions: if the record cannot be written, the action does not happen.
