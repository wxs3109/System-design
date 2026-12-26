# Passwords of programs

The website of the doctor's office needs a password for its database. Where is it written?

## Not in the code

In many projects, it is in the code: `password = "sun123"`. Then everybody who can see the code has it, and so does everybody who ever copied it. If you delete the line, it is *still in the history* of Git. And if the project becomes public by mistake, programs find such a password within minutes.

There are better places. From good to best:

1. **A store for secrets.** The program gets the password from there when it starts. The store writes down who took which password, and you can change it in one place.
2. **A password for one hour.** The store makes a new one for each program, and it ends by itself. A stolen one is soon worth nothing.
3. **No password at all.** The cloud knows which program is running on which machine. So the program says "I am `letters`", and the platform confirms it. The database accepts this. Nobody has anything that could be stolen from a file.

Use number 3 where it is possible. Number 1 is for the passwords that others give you, for example the key of a payment company.

But how does the program prove to the *store* who it is? Also with number 3. Otherwise you would need a password to get the password.

**The passwords of your users are something else.** You never need to read them again, only to compare. So do not encrypt them. Save a slow **hash** of each one, for example with Argon2id, together with a random piece for each user (a salt). It cannot be calculated back.

## Changing a password while everything is running

The database password must be changed. If you change it in the database first, all programs with the old one fail. If you change it in the programs first, they fail until the database knows the new one.

So there must be a time in which **both are valid**:

1. The database accepts a second password. Both work.
2. Give the new one to all programs, one after the other.
3. Look: is anybody still using the old one?
4. If nobody is, switch the old one off.

This is always the same pattern: first *both*, then change, then look, and only then take the old one away. You have seen it with the main key, and it is the same with certificates and with signing keys.

**And if a password has been stolen?** Then do not wait. Make a new one and *switch off the old one*, even if something breaks for a few minutes. Only after that look at what the thief did with it. Deleting the line from the code does not help, because the thief has it already.

**Certificates** also have an end date. One forgotten certificate, and at midnight nobody can get to the site any more. So let a program renew them, and let another one warn you 14 days before the end.
