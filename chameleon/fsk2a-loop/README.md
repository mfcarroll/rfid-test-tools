# Chameleon Ultra FSK2a loop (experimental)

Page: https://mfcarroll.github.io/rfid-test-tools/chameleon/fsk2a-loop/

The page loads a loop into a CU slot, and the CU then sends that loop to a reader. It's for T5577 tags whose blocks
hold a format the CU can't emulate. One example is a 7-block tag with an empty block 7 and Manchester-coded
data in blocks 1 to 6. It connects over USB in Chrome or Edge on a computer, or over Bluetooth in the same browsers and
in the Bluefy app on an iPhone. Loading the loop and flashing the firmware both work over either link.

## The loop

The CU sends FSK2a at RF/50, like a T5577 set to that modulation and bit rate. Each loop has three parts:

1. a run of zeros (32 for an empty block),
2. a run of ones,
3. up to 96 data bits. If Manchester pairs is ticked, the CU sends each data bit as two bits, 1 as 10 and 0 as 01.

The loop can be up to 256 bits long. For the 7-block example, the loop is 32 zeros, 4 ones and 94 data bits, which
makes 224 bits, the length of 7 blocks.

There are two ways to fill in the fields:

- **Data bits (before Manchester coding).** Enter them in hex or binary, with the number of bits to use. 94 bits
  take 24 hex digits, and the page drops the last 2 bits. If Manchester pair is ticked, the CU sends twice as many
  bits. For comparison, a standard Paradox frame is 96 bits on air (4 zeros, 4 ones and 88 Manchester bits) and
  holds 44 data bits.
- **T5577 blocks.** Paste blocks 1 to the tag's max block, 8 hex digits each, then press Use these blocks. The page
  joins the blocks in the order the tag sends them. It then finds the longest run of zeros that has a run of ones
  after it, and Manchester pairs after that. If no position gives Manchester pairs, it takes the rest as plain bits.
  It fills in the fields with what it found.

## The slots

The page shows what each of the eight slots holds: its LF card, whether its HF side is on, and the loop's mode. Tick
the slots the loop goes into and choose a mode for each one. Door test in slots 5 to 8 ticks four slots, one per mode,
and is the default. Door test in slots 1 to 4 does the same in the first four. If two or more slots already hold the
loop, the page opens with those ticked instead.

| mode         | how it plays                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Normal       | ten loops, then a check that the reader is still there                                                                    |
| Fresh start  | the loop starts from its ones, about 2 ms after the reader's field comes on, each time it comes on                        |
| Active drive | the same start, with the CU driving its coil at the frequency it measured from the reader                                 |
| Auto         | fresh start and active drive in turns, one field each. In a field that stays on, turns of four loops that grow to sixteen |

Back up, load and set modes downloads a backup of every slot, then replaces the LF card in each ticked slot. If Turn
HF off in the ticked slots is ticked, HF stays off in them until you restore the backup or turn it on again in the CU
app. The page then loads each slot again and checks that they all hold the same loop. Load can also copy the loop from
a slot that already holds it.

Backup and restore puts back every slot's LF card, nickname and mode, and whether its HF side is on.

## The door test

⚠ A Proxmark reads the loop, and readers in the field accept it only some of the time so far. The door test is for
finding out why. Start testing checks the slots and clears the last results. After the reader, connect again and press
Read the results. They show how many times each slot saw a reader's field, and the frequency Active drive and Auto
measured.

On the bench, a Proxmark pulsed its field 214 ms on and 290 ms off, as one reader does. Normal then gave the reader two
whole frames in one pulse and one in the next. Fresh start gave two in every pulse. Active drive and Auto gave two in
most pulses. The Proxmark read the card in every pulse in all four modes. The modes haven't been tried at a door yet.

## Privacy

The page sends the bits only to the CU. The log and the report never include them. A backup file does hold your cards'
data, so keep it somewhere private.

## Firmware

- `firmware/fsk2a-loop-drives-a9303c9d-ultra-dfu-app.zip`:
  [`exp/fsk2a-loop-drives`](https://github.com/mfcarroll/ChameleonUltra/tree/exp/fsk2a-loop-drives) at `a9303c9d`: the
  loop's tag type on `exp/phase-learn` `36abcdce`, a later commit than the auto page's build. Reports
  `v2.3.0-47-ga9303c9` (2026-12-23 22:15 UTC).
- `../common/firmware/stock-v2.3.0-ultra-dfu-app.zip`: stock v2.3.0.

Flashing keeps the CU's slots. Stock firmware doesn't have the loop's tag type, so put another card in that slot
before flashing stock.

The tag type is 290. Command 5090 sets the slot's loop and 5091 reads it back. The slot data is 16 bytes: the number
of data bits, the number of zeros, the number of ones, a flags byte (bit 0 for Manchester pairs), then the data bits,
first bit in the top bit of byte 4. Command 3120 sets a slot's mode: `0x08` Normal, `0x10` Fresh start, `0xd6` Active
drive, `0xd7` Auto. These numbers are only in this experiment, not in upstream firmware.

## Files

| file           | what                                                                           |
| -------------- | ------------------------------------------------------------------------------ |
| `index.html`   | the page                                                                       |
| `main.js`      | the form, and the page's part of the slot table                                |
| `loop.js`      | the slot data, reading bits, and finding the loop in T5577 blocks              |
| `modes.js`     | the four modes' names, and the door test's slots                               |
| `selftest.mjs` | `node selftest.mjs` checks `loop.js`, and runs the page against a simulated CU |
| `firmware/`    | the experiment's build                                                         |

The connect, slot, backup and results steps are `../common/fsk-page.js`, which the auto page and others share.

GPL-3.0.
