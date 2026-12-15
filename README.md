# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/Anggit98tkj/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/Anggit98tkj/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the make.fun bounty
[u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636):
read the lowercase ASCII text in `/input/<id>.in`, write the ten most
frequent words to `/output/<id>.out` as `<word> <count>` lines, count
descending then word ascending. Least CPU time wins.

## How it works

`main.ts` runs as `node main.ts` with the standard library only. It
samples the average word length in the first 32 KiB and picks one of
two exact counting paths:

- Short words (ordinary text): one scan over the raw bytes builds a
  base 31 hash per word and counts in a custom open addressing hash
  table with three `Int32` slots per entry (offset, hash, packed
  length and count). No string is allocated per word. The hash encodes
  words of up to 6 letters injectively, and longer words are always
  confirmed byte by byte, so hash collisions can never merge two
  different words. The best ten are kept by insertion over the distinct
  words only.
- Very long words: the engine's own `split` and `Map` win there,
  because their hashing and comparing run in native code.

Ties are broken by ascending byte order, a word that begins another
coming first, and fewer than ten distinct words simply produce fewer
lines.
