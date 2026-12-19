// Minimal synchronous API around KataGo's search for a single-threaded
// WebAssembly build (no pthreads). One query = one JSON string in, one JSON
// string out, in the same format as KataGo's analysis engine.
//
// Query fields:
//   size        board size (square), default 19
//   komi        default 7.5
//   rules       "chinese" (default), "japanese", "tromp-taylor", ...
//   moves       [[color, x, y], ...]; color "B"/"W"; x,y 0-based from the top-left; pass = x < 0
//   visits      total root visits to reach (the tree is kept between queries
//               on the same position, so 50, 100, 200 ... grows one search)
//   continue    keep the tree from the previous query if the position matches (default true)
//   ownership, policy  include ownership / raw policy
//   pvLen       PV length (default 15)
//   wideRootNoise, rootPolicyTemperature   optional search tweaks for weaker play
#include "../core/global.h"
#include "../core/config_parser.h"
#include "../core/logger.h"
#include "../game/board.h"
#include "../game/boardhistory.h"
#include "../game/rules.h"
#include "../neuralnet/nneval.h"
#include "../neuralnet/nninterface.h"
#include "../search/search.h"
#include "../program/setup.h"
#include "../external/nlohmann_json/json.hpp"

#include <emscripten.h>
#include <map>
#include <sstream>

using json = nlohmann::json;
using namespace std;

static Logger* logger = NULL;
static string modelFile;
static map<int, NNEvaluator*> evals;
// two independent searches: slot 0 for play/analysis, slot 1 for background review
static Search* searches[2] = {NULL, NULL};
static int searchSizes[2] = {0, 0};
static string lastKeys[2];
static SearchParams baseParams;
static string out;
// search and NN server threads: 1 in the single-threaded build; the multi-threaded build (pthreads,
// for cross-origin isolated pages: the web app's standalone edition) sets it with kg_threads()
static int numThreads = 1;

static NNEvaluator* evalFor(int size) {
  auto it = evals.find(size);
  if(it != evals.end())
    return it->second;
#ifndef KATAGO_SINGLE_THREAD
  // one evaluator at a time: the server threads (and the searches' threads) come from a fixed pool
  // of Web Workers, created before the first query, which a second board size would run out of
  for(int s = 0; s < 2; s++) {
    if(searches[s] != NULL && searchSizes[s] != size) {
      delete searches[s];
      searches[s] = NULL;
      searchSizes[s] = 0;
      lastKeys[s] = "";
    }
  }
  for(auto& kv : evals)
    delete kv.second;
  evals.clear();
#endif
  vector<int> gpuIdx(numThreads, 0);
  NNEvaluator* e = new NNEvaluator(
    "net", modelFile, "", logger,
    1,           // max batch
    size, size,
    true,        // requireExactNNLen
    true,        // inputsUseNHWC
    12,          // cache 2^12 entries (memory matters on phones)
    8,           // mutex pool
    false, "", "", false,
    enabled_t::False, enabled_t::True,
    numThreads, gpuIdx, "kg-wasm", true, 0
  );
#ifndef KATAGO_SINGLE_THREAD
  e->spawnServerThreads();
#endif
  evals[size] = e;
  return e;
}

static Loc locOf(const json& m, int size) {
  int x = m.at(1).get<int>(), y = m.at(2).get<int>();
  if(x < 0 || y < 0)
    return Board::PASS_LOC;
  return Location::getLoc(x, y, size);
}

extern "C" {

// multi-threaded build: the number of search threads and NN server threads, before kg_init
EMSCRIPTEN_KEEPALIVE void kg_threads(int n) {
#ifndef KATAGO_SINGLE_THREAD
  numThreads = n < 1 ? 1 : n > 32 ? 32 : n;
#else
  (void)n;
#endif
}

EMSCRIPTEN_KEEPALIVE int kg_init(const char* model) {
  try {
    modelFile = model;
    Board::initHash();
    ScoreValue::initTables();
    NeuralNet::globalInitialize();
    logger = new Logger(nullptr, false, false, false, false);
    map<string, string> kv = {
      {"numSearchThreads", "1"},
      {"nnMaxBatchSize", "1"},
      {"reportAnalysisWinratesAs", "BLACK"},
    };
    ConfigParser cfg(kv);
    baseParams = Setup::loadSingleParams(cfg, Setup::SETUP_FOR_ANALYSIS, false);
    baseParams.numThreads = numThreads;
    return 1;
  }
  catch(const exception& e) {
    out = e.what();
    return 0;
  }
}

EMSCRIPTEN_KEEPALIVE const char* kg_last_error() { return out.c_str(); }

EMSCRIPTEN_KEEPALIVE const char* kg_query(const char* q) {
  json res;
  try {
    json query = json::parse(q);
    int size = query.value("size", 19);
    if(size < 2 || size > 19)
      throw StringError("bad size");
    double komi = query.value("komi", 7.5);
    string rulesName = query.value("rules", string("chinese"));
    Rules rules = Rules::parseRules(rulesName);
    rules.komi = (float)komi;

    Board board(size, size);
    if(query.contains("initialStones")) {
      for(const json& m : query["initialStones"]) {
        string c = m.at(0).get<string>();
        board.setStone(locOf(m, size), (c == "W" || c == "w") ? C_WHITE : C_BLACK);
      }
    }
    Player pla = query.value("initialPlayer", string("B")) == "W" ? P_WHITE : P_BLACK;
    BoardHistory hist(board, pla, rules, 0);
    if(query.contains("moves")) {
      for(const json& m : query["moves"]) {
        string c = m.at(0).get<string>();
        Player mp = (c == "W" || c == "w") ? P_WHITE : P_BLACK;
        Loc loc = locOf(m, size);
        if(!hist.isLegal(board, loc, mp))
          throw StringError("illegal move " + m.dump());
        hist.makeBoardMoveAssumeLegal(board, loc, mp, NULL);
        pla = getOpp(mp);
      }
    }
    if(query.contains("toPlay"))
      pla = query["toPlay"].get<string>() == "W" ? P_WHITE : P_BLACK;

    SearchParams params = baseParams;
    int64_t visits = query.value("visits", 100);
    params.maxVisits = std::max<int64_t>(1, visits);
    params.maxPlayouts = ((int64_t)1) << 50;
    params.maxTime = query.value("maxTime", 1.0e20);
    bool wantOwnership = query.value("ownership", false);
    if(query.contains("wideRootNoise"))
      params.wideRootNoise = query["wideRootNoise"].get<double>();
    if(query.contains("rootPolicyTemperature"))
      params.rootPolicyTemperature = query["rootPolicyTemperature"].get<double>();

    NNEvaluator* nnEval = evalFor(size);
    int slot = query.value("slot", 0) == 1 ? 1 : 0;
    Search*& g_search = searches[slot];
    string& lastKey = lastKeys[slot];
    if(g_search == NULL || searchSizes[slot] != size) {
      delete g_search;
      g_search = new Search(params, nnEval, logger, slot ? "kg-wasm-review" : "kg-wasm-search");
      searchSizes[slot] = size;
      lastKey = "";
    }
    string key = to_string(size) + "|" + rulesName + "|" + to_string(komi) + "|" + (query.contains("initialStones") ? query["initialStones"].dump() : string()) + "|" + (query.contains("moves") ? query["moves"].dump() : string()) + "|" + (pla == P_BLACK ? "B" : "W") + "|" + to_string(params.wideRootNoise) + "|" + to_string(params.rootPolicyTemperature) + "|" + (wantOwnership ? "o" : "");
    bool reuse = query.value("continue", true) && key == lastKey;
    if(wantOwnership != g_search->alwaysIncludeOwnerMap)
      g_search->setAlwaysIncludeOwnerMap(wantOwnership);
    if(reuse) {
      g_search->setParamsNoClearing(params);
    }
    else {
      g_search->setParams(params);
      g_search->setPosition(pla, board, hist);
      lastKey = key;
    }
    g_search->runWholeSearch(pla);

    bool ok = g_search->getAnalysisJson(
      P_BLACK,
      query.value("pvLen", 15), false,
      query.value("policy", false),
      query.value("ownership", false), false, false, false, false,
      res
    );
    if(!ok)
      throw StringError("no analysis");
    res["toPlay"] = pla == P_BLACK ? "B" : "W";
    res["visits"] = g_search->getRootVisits();
    res["isGameOver"] = hist.isGameFinished;
    if(hist.isGameFinished) {
      res["winner"] = hist.winner == P_BLACK ? "B" : hist.winner == P_WHITE ? "W" : "";
      res["finalScoreBlack"] = -hist.finalWhiteMinusBlackScore;
    }
  }
  catch(const exception& e) {
    res = json::object();
    res["error"] = e.what();
  }
  out = res.dump();
  return out.c_str();
}

}
