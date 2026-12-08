# Giai điệu Việt Nam: signed-in music player

The existing `/tools/vietnam-music` route lists all eight tracks from metadata.
The full, supplied three-language programme is optional private runtime data and
must not be committed to this public repository. On missing/invalid seed or a
different signed-in account the route falls back to metadata; that account can
still import its own programme. Local overrides and saved media are keyed by
the authenticated account and stay on that browser. Browser storage may be
cleared or evicted. It is not a synced backup.

## Private seed (operator only)
* In the existing Worker configuration, set `VNM_PROGRAM_OWNER` to the email
  verified by normal App-Management authentication, using its current secret
  management process. Do not copy the identity or seed values into issue
  logs, public CI, preview bundles, or the Git repository.
* Gzip the UTF-8 input JSON, base64-encode without line wrapping, and split into
  chunks of at most 4,000 characters, saved in order as `VNM_PROGRAM_1` through
  `VNM_PROGRAM_4`. Clear unused chunks when replacing the seed; the parser
  fails closed on corrupt or unexpected input. Confirm that the intended
  account sees 156 lines on a fresh browser and a second account does not.
* The supplied MP4s can be saved on each device once. Do not place them under
  `public/` or upload to a public service. Confirm permission and approved
  private media storage separately before offering preloaded MP4 streaming.

## Timing
The lyric follows the current playback clock including rewind and seek.
Uncalibrated passages are estimates, not verified per-line timing. Adjust
intro/offset or add time marks against the exact recording. Local/online
videos with no supplied lyrics are not presented as lyric-synced.
