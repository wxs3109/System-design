# Design a File Sync System

Ana has a folder "Trip" on her laptop. In it are `plan.docx` and `beach.mp4`, a video of 2 GB. The same folder is on her phone, and she shares it with Ben. When she changes something in one place, it changes everywhere.

Build the system behind such a folder.

## The numbers

| | |
|---|---|
| People who use it on one day | 50 million, with 3 devices each |
| Changes for each person and day | 10 |
| All files together | about 1 EB (one million TB) |
| Size of one file | mostly smaller than 1 MB, at most 50 GB |
| Other devices that are online see a change | usually within 15 seconds |

## What it promises

- No saved change is lost. This is also true when two people changed the same file without internet.
- If an upload breaks, it goes on where it stopped.
- Old versions and deleted files can be brought back for 30 days.
- When Ana stops sharing the folder with Ben, he cannot download anything from it after 60 seconds.

Not part of the task: two people writing in the same document at the same time, searching in files, and showing previews.

## How to use this case

First, take 30 minutes and [try it yourself](02-file-sync-review-and-practice.md). Then read [the design](01-file-sync-progressive-design-mainline.md) step by step.
