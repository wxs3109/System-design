# Data organization and schema contracts

In a recipe app, people write comments. Under each comment stands the name of its author. Where do you store this name?

## Normalization and write ownership

The first way: the name is stored once, in the user record. The comment has only the ID.

```text
User(user_id, name)
Comment(comment_id, recipe_id, author_id, text)
```

This is called **normalized**: every fact has exactly one place. If Tom changes his name, one row changes, and it is right everywhere.

The price is paid when you read. A page with 50 comments must also find the names of their authors. In one relational database, this is a join, and with an index it is cheap. **So start this way.**

## Denormalization: Duplicate fields for explicit read paths

The second way: copy the name into every comment. The page now needs only one read. This pays off when the names are far away, for example in another service.

But Tom has written 12,000 comments. If he changes his name, 12,000 rows must follow, and for some minutes old and new names are mixed.

So compare three things before you copy a field:

| Question | Name of the author | "This user is blocked" |
|---|---|---|
| How often is it read? | 2,000 times per second | 2,000 times per second |
| How often does it change? | Perhaps once a year per user | Rarely |
| What if the copy is old? | An old name for some minutes. Harmless | A blocked user can still write. **Not acceptable** |

Copy the name if you must. Do not copy the block. Ask the user record each time.

## Embedding versus references

A recipe has ingredients and comments. Should they be *inside* the recipe record, or be records of their own?

- **Ingredients: inside.** There are at most 30, they are always shown with the recipe, and they change with it.
- **Comments: on their own.** Nobody knows how many there will be. A famous recipe has 40,000 comments of 200 bytes. Inside the recipe, that would be 8 MB to read each time somebody only wants the ingredients.

A short list with a limit may go inside. A list that grows without end never does.

## State fields and transitions

A recipe can be a draft, public or hidden. A beginner writes two fields: `is_public` and `is_hidden`. Two yes/no fields have four combinations, and one of them is nonsense: public *and* hidden. Sooner or later, a mistake in the program produces it, and nobody knows what to show.

Use one field with the allowed values:

```text
state: DRAFT, PUBLIC or HIDDEN
```

Now a recipe is always in exactly one state. To change it, name the state that you expect: "set `PUBLIC` *if it is still* `DRAFT`". Then a late click cannot make a hidden recipe public again. You know this from [state machines](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/04-state-machine-compensation-and-reconciliation.md).

## Timestamp semantics

A field with the name `time` is a trap. Tom writes a comment on the train at 18:00, without a connection. His phone sends it at 21:00. Which time is it? Both are useful, so give them names that say what they mean:

| Field | Tom's comment | Used for |
|---|---|---|
| `written_at` | 18:00, from his phone | Shown to the reader |
| `received_at` | 21:00, from your server | "What is new since my last visit?" |

If the list "new since 20:00" used 18:00, readers would never see the comment.
