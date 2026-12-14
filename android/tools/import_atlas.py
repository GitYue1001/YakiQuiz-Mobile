"""Python 3.11+. Import only data from the authorized offline V4 release, never execute it."""
import base64, gzip, hashlib, json, lzma, re, sys
from pathlib import Path

raw=Path(sys.argv[1]).read_bytes()
if hashlib.sha256(raw).hexdigest()!='ec12ba6c818af8836b9e71b0f4b44a595608ba13c0177a559fff4c7541d2790f':
    raise ValueError('Expected the original Taizen-V4-illustrated.html')
html=raw.decode('utf8')
out=Path(__file__).resolve().parents[1]/'app'/'assets'/'atlas'
out.mkdir(exist_ok=True)
def value(name):return html.split('window.'+name+'=',1)[1].split(';',1)[0]
def expand(table,fields):
    return [{k:v[i] for k,v in table['cols'].items() if k in fields and v[i] is not None} for i in range(table['length'])]
def write(name,js,data):
    text=json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('\u2028','\\u2028').replace('\u2029','\\u2029')
    (out/name).write_text('/* 言の庭 V4 preview · see CREDITS.md */\nwindow.'+js+'='+text+';\n','utf8')
source=json.loads(lzma.decompress(base64.b64decode(value('KOTOBA_PACK')[2:-1])))
meta=json.loads(gzip.decompress(base64.b64decode(value('KOTOBA_AUDIO')[1:-1])))
images=json.loads(value('KotoArt')); sounds=json.loads(value('INLINE_SOUND'))
art=source['art'];used=set()
for scene in art:
    used.add(scene['id'])
    frames=scene.get('frames') or []
    if frames and scene['id'] not in [f.get('image') for f in frames]:
        frames.insert(0,{'image':scene['id'],'label':'全景','anchors':scene['anchors']})
    for frame in frames:used.add(frame.get('image') or scene['id'])
assert used==set(images),(len(used),set(images)-used)
for key,encoded in images.items():
    binary=base64.b64decode(encoded,validate=True)
    assert re.fullmatch(r'[a-zA-Z0-9_-]+',key) and binary[8:12]==b'WEBP'
    (out/(key+'.webp')).write_bytes(binary)
clips={}
for text,(path,kind,provider,*_) in meta['clips'].items():
    if kind!='synthetic' or not provider.startswith('voicevox_metan') or path not in sounds:continue
    binary=base64.b64decode(sounds[path],validate=True); assert binary.startswith(b'OggS')
    key=hashlib.sha256(binary).hexdigest()[:20]; (out/(key+'.ogg')).write_bytes(binary);clips[text]=key
fields='term reading zh level source sourcePage levelSource exampleSource example exampleZh connection chapter category compare form aliases label warning usage'.split()
words=expand(source['lex']['words'],fields);grammar=expand(source['lex']['grammar'],fields)
chapters=[{k:l[k] for k in ['id','title','level','lead','cards','source']} for l in source['lessons']]
quiz=expand(source['quiz'],source['quiz']['cols']);assert len(set(q['id'] for q in quiz))==len(quiz)
write('library.js','YQ_ATLAS',{**dict(art=art,words=words,grammar=grammar,chapters=chapters,quiz=quiz)})
write('sound.js','YQ_ATLAS_SOUND',clips)
print('words/grammar/chapters/art/images/quiz/audio keys/files',*[len(t) for t in [words,grammar,chapters,art,images,quiz,clips,set(clips.values())]])
if [len(words), len(grammar), len(images), len(quiz), len(set(clips.values()))] != [9006, 1961, 201, 2551, 664]:
    raise ValueError('Incomplete atlas')
