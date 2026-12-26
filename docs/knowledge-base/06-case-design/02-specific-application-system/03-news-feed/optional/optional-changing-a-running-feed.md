# Optional: changing a running feed

Our network was small, and Ben's feed came from one question to the database. Now we want ready lists. But 50 million people are using the app at this moment. How do we change it, so that nobody notices?

1. **Write both.** From now on, each new post also goes into the lists. Nobody reads them yet. If this goes wrong, no one sees it.
2. **Fill in the past.** A program makes the lists for the older posts, person by person. It works slowly, mostly at night. A post can arrive from step 1 and from step 2. That is fine, because the same number is in a list only once.
3. **Compare in secret.** Ben opens his feed and gets the old answer. In the background, we also make the new one and compare them. Are they the same? If not, look at examples and find the mistake.
4. **Change slowly.** 1% of the people get the new feed. Then 10%, 50%, 100%. Look at the speed and at the complaints. If something is wrong, go back. This takes seconds, because the old way still works.
5. **Clean up.** Some weeks later, stop using the old way for everybody who has a list. Keep it for people who come back after a month.

Two things are often forgotten:

- In step 3, some differences are *right*. A post from ten seconds ago is in the old answer, but not yet in the list. So compare only posts that are older than a minute.
- Step 5 is also work. If you skip it, you have two systems for ever.

This way of changing works not only for feeds. More about it is in [evolution and data migration](../../../../05-general-design-patterns/10-evolution-and-data-migration/README.md).
