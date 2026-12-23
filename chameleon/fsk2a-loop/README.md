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

Load into the slot replaces the slot's LF card with the loop and makes the slot active. The page then reads the slot
back and checks that it holds what it sent.

⚠ The page only checks that the CU stored the loop. Whether a reader accepts it hasn't been tried with a real
reader.

## Privacy

The page sends the bits only to the CU. The log records the loop's layout (its lengths), never its bits.

## Firmware

- `firmware/fsk2a-loop-0d0ea507-ultra-dfu-app.zip`: [`exp/fsk2a-raw-loop`](https://github.com/mfcarroll/ChameleonUltra/tree/exp/fsk2a-raw-loop) at `0d0ea507`, upstream `main` at
  `d2757aeb` with the loop's tag type added. Reports `v2.3.0-151-g0d0ea50` (2026-12-21 21:20 UTC).
- `../common/firmware/stock-v2.3.0-ultra-dfu-app.zip`: stock v2.3.0.

Flashing keeps the CU's slots. Stock firmware doesn't have the loop's tag type, so put another card in that slot
before flashing stock.

The tag type is 290. Command 5090 sets the slot's loop and 5091 reads it back. The slot data is 16 bytes: the number
of data bits, the number of zeros, the number of ones, a flags byte (bit 0 for Manchester pairs), then the data bits,
first bit in the top bit of byte 4. These numbers are only in this experiment, not in upstream firmware.

## Files

| file           | what                                                              |
| -------------- | ----------------------------------------------------------------- |
| `index.html`   | the page                                                          |
| `main.js`      | connecting, the form and loading the slot                         |
| `loop.js`      | the slot data, reading bits, and finding the loop in T5577 blocks |
| `selftest.mjs` | `node selftest.mjs` checks `loop.js` on made-up loops             |
| `firmware/`    | the experiment's build                                            |

GPL-3.0.
