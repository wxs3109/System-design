# Optional: Client Sync Engine

The program on Ana's laptop has a hard question. `old.txt` is on the server, but not on the laptop. What happened?

- Ben put it there a moment ago. Then **download** it.
- Ana has just deleted it here. Then **delete it on the server**.

These are opposite answers! If the program looks only at the laptop and at the server, it cannot know. So it needs a third thing: **what both looked like the last time when they were the same**.

| Last time | Laptop now | Server now | What happened | What to do |
|---|---|---|---|---|
| not there | not there | there | New on the server | Download |
| version 7 | not there | version 7 | Deleted here | Delete on the server |
| version 7 | changed | version 7 | Changed here | Upload |
| version 7 | version 7 | version 8 | Changed there | Download |
| version 7 | changed | version 8 | Changed on both sides | Keep both |

This small list lies in a little database on the laptop. It is changed only after a file is really done.

## Writing a file safely

The laptop downloads version 8 of `plan.docx`. If the power goes off in the middle, half a file would be there, and the program would think that Ana changed it. It would upload this broken file for everybody!

So download it under another name first, for example in a hidden folder. Check the fingerprint. Then give it the right name in one step. The computer does this completely or not at all.

And just before this step, look once more if Ana has changed the file in the meantime. If yes, keep both.
