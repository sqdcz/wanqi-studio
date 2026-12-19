# Multi-threaded WebAssembly build of KataGo (Eigen backend, pthreads) with the same C API, for
# cross-origin isolated pages (the web app's standalone edition, 2026-12-03).
#   source <emsdk>/emsdk_env.sh && make -C wasm -f Makefile.mt -j4
SRC_DIR := ..
OUT := out-mt
EIGEN ?= /home/user/build/eigen-3.4.0
ZLIB ?= /home/user/build/zlib-src
ZSRCS := adler32.c compress.c crc32.c deflate.c gzclose.c gzlib.c gzread.c gzwrite.c infback.c inffast.c inflate.c inftrees.c trees.c uncompr.c zutil.c
ZOBJS := $(patsubst %.c,$(OUT)/zlib/%.o,$(ZSRCS))

SRCS := \
  core/global.cpp core/base64.cpp core/bsearch.cpp core/config_parser.cpp core/datetime.cpp \
  core/elo.cpp core/fancymath.cpp core/fileutils.cpp core/hash.cpp core/logger.cpp core/makedir.cpp \
  core/md5.cpp core/multithread.cpp core/parallel.cpp core/rand.cpp core/rand_helpers.cpp core/sha2.cpp \
  core/threadsafecounter.cpp core/threadsafequeue.cpp core/timer.cpp core/commandloop.cpp \
  game/board.cpp game/rules.cpp game/boardhistory.cpp game/graphhash.cpp \
  dataio/sgf.cpp dataio/loadmodel.cpp dataio/homedata.cpp dataio/files.cpp \
  neuralnet/nninputs.cpp neuralnet/sgfmetadata.cpp neuralnet/modelversion.cpp neuralnet/nneval.cpp \
  neuralnet/desc.cpp neuralnet/eigenbackend.cpp \
  search/timecontrols.cpp search/searchparams.cpp search/mutexpool.cpp search/search.cpp \
  search/searchnode.cpp search/searchresults.cpp search/searchhelpers.cpp search/searchexplorehelpers.cpp \
  search/searchmirror.cpp search/searchmultithreadhelpers.cpp search/searchnnhelpers.cpp \
  search/searchtimehelpers.cpp search/searchupdatehelpers.cpp search/distributiontable.cpp \
  search/localpattern.cpp search/searchnodetable.cpp search/subtreevaluebiastable.cpp \
  search/patternbonustable.cpp search/analysisdata.cpp search/reportedsearchvalues.cpp \
  program/setup.cpp program/playutils.cpp \
  wasm/kgapi.cpp

OBJS := $(patsubst %.cpp,$(OUT)/%.o,$(SRCS))

CXXFLAGS := -std=c++17 -O3 -DNDEBUG -DUSE_EIGEN_BACKEND -pthread -DBYTE_ORDER=1234 \
  -msimd128 -msse -msse2 -msse3 -mssse3 -msse4.1 \
  -fexceptions -Icompat -I$(ZLIB) -I$(EIGEN) -I../external/filesystem-1.5.8/include -I../external -Wno-deprecated-declarations

LDFLAGS := -O3 -fexceptions -pthread -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=134217728 -sMAXIMUM_MEMORY=2147483648 \
  '-sPTHREAD_POOL_SIZE=(Module["poolSize"]||4)' -sPTHREAD_POOL_SIZE_STRICT=2 -sDEFAULT_PTHREAD_STACK_SIZE=2097152 \
  -sMODULARIZE=1 -sEXPORT_NAME=KataGoModule -sENVIRONMENT=worker,web,node \
  -sEXPORTED_FUNCTIONS=_kg_init,_kg_query,_kg_last_error,_kg_threads,_malloc,_free \
  -sEXPORTED_RUNTIME_METHODS=ccall,cwrap,FS,UTF8ToString \
  -sFILESYSTEM=1 -sSTACK_SIZE=4194304

$(OUT)/katago-mt.js: $(OBJS) $(ZOBJS)
	em++ $(OBJS) $(ZOBJS) $(LDFLAGS) -o $@

$(OUT)/zlib/%.o: $(ZLIB)/%.c
	@mkdir -p $(dir $@)
	emcc -O3 -pthread -DHAVE_UNISTD_H -c $< -o $@

$(OUT)/%.o: $(SRC_DIR)/%.cpp
	@mkdir -p $(dir $@)
	em++ $(CXXFLAGS) -c $< -o $@

clean:
	rm -rf $(OUT)
