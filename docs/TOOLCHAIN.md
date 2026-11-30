# MeetStone toolchain notes

## Required for engine tests

- Rust **1.97.1** (`rust-toolchain.toml`) + target `wasm32-unknown-unknown`
- Crates.io: `tari_template_lib` **0.37**, `tari_template_test_tooling` **0.49**
- `cargo test` compiles the template to WASM via the test harness (first run is slow)

## Judge path without Rust

Open https://jiggy-cadence.github.io/meetstone/ — walletless sim remains the submission demo.

## Known skew

QuietTicket (`hycorange/quiet-ticket`, same contest round) proved this exact
shape: custom `#[template]` + `tari_template_test_tooling` engine tests +
walletless sim + GitHub Pages. MeetStone mirrors its structure and swaps the
state machine from polls/votes to meetings/attendance.
