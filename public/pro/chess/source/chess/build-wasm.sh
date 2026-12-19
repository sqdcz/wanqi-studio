#!/bin/bash
# Stockfish 18, small network only (the web app's chess engine) -> single-threaded WebAssembly
#   ./build-wasm.sh simd    -> ../out/stockfish.js / stockfish.wasm (WebAssembly SIMD)
#   ./build-wasm.sh nosimd  -> ../out/stockfish-nosimd.js / stockfish-nosimd.wasm
#                              (MVP WebAssembly, legacy glue JS for old browsers)
# The no-SIMD build is linked with -sWASM_BIGINT=0 and post-processed by the
# web app's engine-src/legacy-wasm.sh (path in LEGACY_WASM).
set -e
VARIANT=${1:-simd}
EMSDK_ENV=${EMSDK_ENV:-/home/user/build/emsdk/emsdk_env.sh}
LEGACY_WASM=${LEGACY_WASM:-/home/user/yijian-xiangqi-prototype/xiangqi-web/engine-src/legacy-wasm.sh}
OUTDIR=${OUTDIR:-../out}
source "$EMSDK_ENV" >/dev/null 2>&1
cd "$(dirname "$0")"

SRCS=$(find . \( -path './emscripten' -o -path './wasm-obj' \) -prune -o -name '*.cpp' -print | sed 's|^\./||' | sort)
CXXFLAGS="-std=c++17 -O3 -funroll-loops -DNDEBUG -DSINGLE_THREAD -DIS_64BIT -DNO_PREFETCH -DUSE_POPCNT -DSMALLNET_ONLY -DNNUE_EMBEDDING_OFF -fno-exceptions -Wno-deprecated"
LDFLAGS=""
OUT=stockfish
if [ "$VARIANT" = simd ]; then
  CXXFLAGS="$CXXFLAGS -msimd128 -msse -msse2 -msse3 -mssse3 -msse4.1 -DUSE_SSE2 -DUSE_SSSE3 -DUSE_SSE41"
else
  OUT=stockfish-nosimd
  CXXFLAGS="$CXXFLAGS -mcpu=mvp"
  LDFLAGS="-sWASM_BIGINT=0"
fi
mkdir -p wasm-obj/$VARIANT "$OUTDIR"
OBJS=""
for f in $SRCS; do
  o=wasm-obj/$VARIANT/$(echo $f | tr '/' '_' | sed 's/\.cpp$/.o/')
  em++ $CXXFLAGS -c $f -o $o &
  OBJS="$OBJS $o"
  while [ $(jobs -r | wc -l) -ge ${JOBS:-4} ]; do sleep 0.2; done
done
wait
LINKDIR=wasm-obj/$VARIANT/link
mkdir -p $LINKDIR
em++ $CXXFLAGS $LDFLAGS $OBJS -o $LINKDIR/$OUT.js \
  --pre-js emscripten/preamble.js \
  -s MODULARIZE=1 -s EXPORT_NAME=Stockfish -s ENVIRONMENT=web,worker,node \
  -s ASYNCIFY=1 -s 'ASYNCIFY_IMPORTS=["emscripten_utils_getline_impl"]' \
  -s ASYNCIFY_IGNORE_INDIRECT=1 \
  -s ALLOW_MEMORY_GROWTH=1 -s INITIAL_MEMORY=67108864 -s MAXIMUM_MEMORY=1073741824 -s STACK_SIZE=8388608 \
  -s FILESYSTEM=1 -s FORCE_FILESYSTEM=1 -s 'EXPORTED_RUNTIME_METHODS=["FS","HEAPU8"]' \
  -s ALLOW_UNIMPLEMENTED_SYSCALLS -s ASSERTIONS=0 --closure 0
if [ "$VARIANT" = simd ]; then
  cp $LINKDIR/$OUT.js $LINKDIR/$OUT.wasm "$OUTDIR"/
  ls -la "$OUTDIR/$OUT.js" "$OUTDIR/$OUT.wasm"
else
  bash "$LEGACY_WASM" $LINKDIR/$OUT.js $LINKDIR/$OUT.wasm "$OUTDIR/$OUT.js" "$OUTDIR/$OUT.wasm"
fi
