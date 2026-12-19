"""Single-process, local Mandarin speech worker. Listens only on a private Unix socket."""
import os, re, json, socketserver, struct, time
from pathlib import Path
from functools import lru_cache
import numpy as np
import lameenc
import sherpa_onnx as so

vits=so.OfflineTtsVitsModelConfig(model="model/model.onnx",lexicon="model/lexicon.txt",tokens="model/tokens.txt")
config=so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(vits=vits,num_threads=2,provider="cpu",debug=False),
    rule_fsts="model/number.fst")
if not config.validate():
    raise RuntimeError("Invalid voice model")
voice=so.OfflineTts(config)
# Read coordinates like a coach: letter then row number. Avoid over-pronouncing punctuation.
def normalize(text):
    text=re.sub(r'[\r\n\t]+','，',text).replace('→','走到').replace('×','乘').replace('AI','人工智能')
    text=re.sub(r'\b([A-Ta-t])\s*(\d+)\b',lambda m:m[1].lower()+' '+m[2],text)
    text=re.sub(r'([A-Ta-t])\s*([一二三四五六七八九十])',lambda m:' '+m[1].lower()+' '+m[2],text)
    text=re.sub(r'([，。！？、])\1+',r'\1',text)
    return text.strip()
@lru_cache(maxsize=32)
def generate(text,rate):
    sample=voice.generate(normalize(text),sid=0,speed=rate)
    signal=np.asarray(sample.samples,dtype=np.float32)
    if len(signal)<1000 or len(signal)>sample.sample_rate*95: raise ValueError()
    peak=float(np.max(np.abs(signal)))
    if not np.isfinite(peak) or peak<0.0001:raise ValueError()
    pcm=(np.clip(signal*(.92/peak),-1,1)*32767).astype("<i2").tobytes()
    codec=lameenc.Encoder()
    codec.set_bit_rate(80)
    codec.set_in_sample_rate(sample.sample_rate)
    codec.set_channels(1)
    codec.set_quality(3)
    return bytes(codec.encode(pcm)+codec.flush())
class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        self.request.settimeout(10)
        try:
            d=json.loads(self.rfile.readline(4096))
            txt=d["text"]
            rate=d.get("rate",1)
            if not isinstance(txt,str) or not 0<len(txt)<=140 or type(rate) not in (float,int) or not .6<=rate<=1.6:raise ValueError()
            result=generate(txt,round(rate,2))
            self.wfile.write(result)
        except Exception:
            return
def serve():
    path=Path("/run/wanqi-voice/speech.sock")
    if path.is_socket():path.unlink()
    with socketserver.UnixStreamServer(str(path),Handler) as srv:
        os.chmod(path,0o600)
        srv.serve_forever()
if __name__=="__main__":
    import sys
    if "--test" in sys.argv:
        for line in ("红方，建议炮二平五。","黑方，建议落在 H 八。","白方下一手可以考虑占据左上角。"):
            start=time.monotonic()
            clip=generate(line,1.0)
            print(len(clip),round(len(clip)/10000,2),'s | elapsed',round(time.monotonic()-start,2))
    else:
        serve()
