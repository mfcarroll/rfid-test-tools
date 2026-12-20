# Chameleon Ultra field measurement (experimental)

https://mfcarroll.github.io/rfid-test-tools/chameleon/field/

Uses the CU to measure a reader's field, to answer "what kind of reader is this?" when a card or fob won't
read. While measuring, the CU emulates nothing: it senses LF and HF fields whatever its slots hold, measures
them and logs the results. The log is in flash: it survives the CU's sleep, a flat battery and a firmware update, so
the CU can go to a reader on battery and report when it's next connected.

## What it measures

**LF.** When a field appears, the CU measures it at the start, after 1 s and after 4 s. Each measurement records:

- 102 ms of the field's envelope at 100 kHz, with the CU's load on, and every dip in it (start, width, depth). This
  comes first, while a reader that sends one command and stops may still be sending.
- the field's level on LF_RSSI with the CU's load off
- the reader's carrier frequency, from the carrier's ripple in that envelope: at 100 kHz, carriers from 100 to 150 kHz
  each land on their own frequency. If the field switches during the capture, the carrier comes from the longest
  stretch with the field on, if it lasts 20 ms. A 15.6 kHz load tone sampled at two rates stands in only for a steady
  field: on a switching one it reported its own line, or the switching itself (124.4 and 120.1 kHz at a door reader).
- the field's timing: 1.8 s with the load off, in 1 ms steps. A drop that reaches a tenth of the field's full level
  (or the no-field level, for a weak field) is the field going off, and the report gives the on and off times. On a
  Proxmark3 pulsing 50 ms on and 100 ms off, it read 52 and 98 ms. A drop that stays above that level is a dip. The
  report gives how deep the dips go, how long they last and how often they come ("dips to about 70 % of full for
  10 ms every 76 ms"). The field stays on through a dip.
- for a Hitag 2 reader, the authentication mode: when a fob completes an authentication within the 102 ms envelope,
  the firmware measures the length of the reader's command after the fob's UID — 32 bits is password mode, 64 bits is
  crypto mode — and logs a short summary (the gap count, the span, and the verdict). It reads the command's length
  only: it classifies the install and recovers no secret. A real fob has to answer, or the reader loops on
  START_AUTH and never sends the 32- or 64-bit command.

While a field lasts, the LEDs are cyan and the field LED follows the field. Each time the field drops below a fixed level, the slots flash red for 150 ms,
and the CU counts the drops. A drop can be a dip or the field going off, and the report's timing says which. The CU
can't watch while its own load is on (about 0.4 s of each measurement).

The page groups the dips into bursts and reads the intervals between gaps as bits. A steady carrier means the
reader waits for a tag to talk. Command-like gaps mean the reader talks first (Hitag, password-protected T55xx or
EM4x05). The page names a Hitag start command when a burst has Hitag timing and a start command's bits. When a
Hitag 2 fob answers in the capture, the safe report also gives the install's authentication mode (password or
crypto) and the measured command length; the raw gap count is in the private details.

**HF.** When a field appears, the CU's ISO 14443-A receiver counts the frames the reader sends: REQA and WUPA polls,
other frames, and frames with receive errors. The page also notes fields that come and go in short bursts, as a
reader in low-power card detection does.

## Limits

- Checked against a Proxmark3, on USB and on battery. Testers have run it at door readers. On LF the CU found the
  Proxmark's carrier at the same offset as earlier measurements, and decoded a Hitag 2 start command
  (`lf cmdread … -c W11000`) to its bits. On HF it counted a 14443-A reader's polls, and logged 14443-B, ISO 15693
  and iCLASS readers as fields with no frames.
- The carrier frequency is on the CU's own crystal, which can be off by up to ±40 ppm.
- The envelope needs the CU's load on. With it off, the CU's detector holds the field's level through gaps of a few
  ms. With the load off or the tone, the report doesn't look for the reader's commands, and only a field that stays
  on gets a carrier frequency, from the load tone. A weak field (about 450 counts on the bench) left the loaded
  envelope at its no-field level, and the report then says it couldn't look for commands. A field that weak also
  doesn't wake the CU. Measure it with Measure now. With the load on, the envelope times a gap well but can't tell a dip from an off: a reader's dips to 70 % took
  it down to the no-field level.
- With the load off, the CU's level falls slowly when a field goes off. An off shorter than about 10 ms never reaches
  the off level, and the timing records it as a dip. The report compares each dip's depth with how far an off that
  long falls, and calls it a short off when the two match. A dip as deep and as short reads the same.
- Firmware before log version 5 (`132414dc`, `a5c8e8c5`) timed the field at 35 % of its swing, so it logged a reader's
  dips as offs. The page re-reads those logs from the lowest and highest levels they kept and from the gaps' lengths
  in the envelope, and marks the result as an estimate.
- The HF receiver only decodes ISO 14443-A, and reports nothing at all for other HF types.
- The log holds about 190 KB, a few hundred LF fields at a door reader. It shares that space with the daily's
  interactive (Hitag) log, so clearing either clears both. Once it is nearly full the CU stops keeping rounds and
  counts them, and the report says so.
- Each wake keeps its first 8 HF fields with no frame and counts the rest. A phone looking for cards makes about 100 a
  minute.
- Measurement starts on after a flash or a flat battery.
- While measuring, the CU's buttons only wake it. A slot change or a reader-mode button function would spoil a
  measurement.
- A reader's field has to last until the CU has woken and started its first measurement. A single PM3
  `lf hitag reader` on battery sometimes doesn't, and the log then shows a wake with no field.
- If the CU resets in the middle of a run (its watchdog, a lockup or a firmware error), the log survives, and the
  report says how many times the CU reset and why.
- Firmware before `8bed4f79` (log version 5 and older) kept the log in RAM only. A flash or a flat battery cleared
  it, and it kept only the last 12 LF measurements, 32 LF fields and 32 HF fields.

## Firmware

The page flashes `8bed4f79`, which reports `v2.3.0-75-g8bed4f7` (2026-12-20 22:34 UTC).

[`exp/field-measure`](https://github.com/mfcarroll/ChameleonUltra/tree/exp/field-measure): the card search page's
`lf-search` firmware with field measurement added. Commands 3160–3165, 3167 and 3168:

| command           | request                                                        | reply                                                      |
| ----------------- | -------------------------------------------------------------- | ---------------------------------------------------------- |
| 3160 mode         | empty, or on (0/1) and the envelope load (0 off, 1 on, 2 tone) | on, load, log version, record size (BE16), log size (BE16) |
| 3161 log          | byte offset (BE16), optionally the most bytes to return (BE16) | up to that many bytes of the log, at most 4000             |
| 3162 clear        | –                                                              | –                                                          |
| 3163 measure      | –                                                              | one LF measurement record, also logged                     |
| 3164 capture      | load, rate in kHz, samples (BE16), analog input, gain divisor  | samples taken (BE32)                                       |
| 3165 capture read | chunk                                                          | 4000 bytes of the capture, 16-bit little-endian            |
| 3167 log info     | –                                                              | the flash log's state (`flash_log_info_t`)                 |
| 3168 log read     | stream offset (LE32), optionally the most bytes (LE16)         | the offset, the stream's end (LE32 each), then the bytes   |

The log's layout is `fm_store_t` in `field_measure.h`, packed and little-endian. Version 2 adds the crash record, this
boot's reset reason and a count of USB replies the CU dropped; version 3 adds the gated carrier, the field timing and
the drop count; version 4 adds the Hitag 2 authentication-mode summary (the reader's post-UID command length);
version 5 times the field's offs against an absolute level and adds its full level, its off level and its dips. The
page still reads version 3 and 4 logs, from CUs on `132414dc` and `a5c8e8c5`. It reads the 36-byte header first,
then the rest in 512-byte pieces, and asks for each piece twice before it gives up. `node selftest.mjs` checks the page's parser and report against a synthetic log in that layout.

Version 6 (`8bed4f79`) keeps the results in a flash log shared with the daily's interactive LF log: the same area at
`0x97000`, start block and entry framing (`flash_log.c`), so each build keeps the other's entries. 3161 then returns
only the counters and what is in progress. The rounds, LF fields, HF fields and status are entries 16 to 19 in the
stream that 3168 reads (`field_measure.h`). A round entry is the version 5 record without the unused ends of its three
arrays. The page steps over the interactive log's entries. `selftest.mjs` reads `testdata/flash-stream.bin`, written
by the firmware's host test (`test_flash_log --dump`).
