# Metrics Monitoring: Parking Lot

Questions that an interviewer may ask at the end.

**"Does the server send its numbers, or do you fetch them?"** Both work. If we fetch, we notice at once that a server does not answer. If it sends, programs that live only for a minute are also seen.

**"How do you get 'the slowest 1%' over many servers?"** Not by averaging the numbers of the servers. Each server counts how many requests took less than 10 ms, 50 ms, 100 ms and so on. These counts can be added.

**"A chart reads 20,000 series and takes a minute."** Calculate the sum of them every 30 seconds in advance, and save it as a new series.
