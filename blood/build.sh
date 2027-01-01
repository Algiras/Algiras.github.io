#!/bin/sh
# Checks, tests and builds the browser modules. Needs Blood, a clang with the wasm32 target, and
# wasm-ld. Set BLOOD_CC and BLOOD_WASM_LD if they are not on PATH.
set -eu
cd "$(dirname "$0")"

build() {
    (cd "$1" && blood check && blood test && blood build "$1.root" --emit cdylib --target wasm32-unknown-unknown -o "../../public/$2")
}

build film drops/film.wasm & film=$!
build finance site/wasm/finance.wasm & finance=$!
build documents site/wasm/documents.wasm & documents=$!
wait $film
wait $finance
wait $documents
