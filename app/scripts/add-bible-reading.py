"""Put a finished reading of a chapter into the Bible page, with its light-up.

Hears the recording against the app's own KJV text, prints every word that does
not match (READ THAT LIST: a run of missing words means the reading skipped
Scripture and must not be used), then notes the second each verse starts.

  pip install pocketsphinx        # small, offline, free
  python scripts/add-bible-reading.py RECORDING.mp3 John 3
"""
import collections, difflib, glob, json, math, os, re, subprocess, sys
from pocketsphinx import Decoder, NGramModel
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'public', 'bible-audio')
# Old words this recognizer has never heard. A new chapter may need more; it says which.
ADD={'listeth':'L IH S T AH TH','bloweth':'B L OW AH TH','goeth':'G OW AH TH','doest':'D UW AH S T','hearest':'HH IH R AH S T','cometh':'K AH M AH TH','knowest':'N OW AH S T','believeth':'B AH L IY V AH TH','doeth':'D UW AH TH','hateth':'HH EY T AH TH','baptizeth':'B AE P T AY Z AH TH','standeth':'S T AE N D AH TH','heareth':'HH IH R AH TH','rejoiceth':'R IH JH OY S AH TH','speaketh':'S P IY K AH TH','testifieth':'T EH S T AH F AY AH TH','receiveth':'R IH S IY V AH TH','giveth':'G IH V AH TH','loveth':'L AH V AH TH','abideth':'AH B AY D AH TH','saith':'S EH TH','barest':'B EH R AH S T','canst':'K AE N S T','verily':'V EH R AH L IY','tarried':'T AE R IY D','aenon':'IY N AH N','ænon':'IY N AH N','salim':'S EY L IH M','judæa':'JH UW D IY AH','reproved':'R IH P R UW V D','nicodemus':'N IH K AH D IY M AH S','whosoever':'HH UW S OW EH V ER','thereof':'DH EH R AH V','whither':'W IH DH ER','unto':'AH N T UW','thou':'DH AW','thee':'DH IY','ye':'Y IY','hath':'HH AE TH','yourselves':'Y ER S EH L V Z','bridegroom':'B R AY D G R UW M',"bridegroom's":'B R AY D G R UW M Z','begotten':'B IH G AA T AH N','purifying':'P Y UH R AH F AY IH NG','baptizing':'B AE P T AY Z IH NG'}
path, book, ch = sys.argv[1], sys.argv[2], int(sys.argv[3])
V = next(b for f in glob.glob(os.path.join(HERE, '..', 'public', 'bible', 'chunk-*.json')) for b in json.load(open(f)) if b['name'] == book)['chapters'][ch - 1]
raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-ar', '16000', '-ac', '1', '-f', 's16le', '-'], capture_output=True, check=True).stdout
T=[(i,x.lower()) for i,v in enumerate(V) for x in re.findall(r"[A-Za-zæÆ']+",v)]
# language model of this chapter (plus an open door for any other word order)
toks=[]
for v in V: toks+=['<s>']+[x.lower() for x in re.findall(r"[A-Za-zæÆ']+",v)]+['</s>']
seq=[x.lower() for _,x in T]
uni=collections.Counter(seq); uni['</s>']=len(V); bi=collections.Counter(zip(seq,seq[1:])); bi[('<s>',seq[0])]=1; N=sum(uni.values())
L=['\\data\\',f'ngram 1={len(uni)+1}',f'ngram 2={len(bi)}','','\\1-grams:','-99 <s> -0.5']+[f'{math.log10(c/N):.4f} {w} -0.5' for w,c in uni.items()]
c1=collections.Counter(a for a,_ in bi.elements())
L+=['','\\2-grams:']+[f'{math.log10(.7*c/c1[a]):.4f} {a} {b}' for (a,b),c in bi.items()]+['','\\end\\','']
import tempfile; LM=tempfile.mkstemp('.arpa')[1]; open(LM,'w').write('\n'.join(L))
d=Decoder(samprate=16000,loglevel='FATAL',lm=None)
new=[x for x in set(seq) if d.lookup_word(x) is None and x not in ADD]
if new: sys.exit('Add these to ADD first: '+' '.join(sorted(new)))
for x in set(seq):
  if d.lookup_word(x) is None: d.add_word(x,ADD[x],True)
  elif x in('saith','unto'): d.add_word(x+'(9)',ADD[x],True)
d.add_lm('ch',NGramModel(d.config,d.logmath,LM))
d.activate_search('ch') if hasattr(d,'activate_search') else d.set_search('ch')
# one utterance per long pause keeps it honest
import array
pcm=array.array('h'); pcm.frombytes(raw); H=160; e=[sum(abs(x) for x in pcm[k:k+H])/H for k in range(0,len(pcm)-H,H)]
cuts=[0]; k=0
while k<len(e):
  if e[k]<120:
    j=k
    while j<len(e) and e[j]<120: j+=1
    if j-k>=35 and (k+j)/2-cuts[-1]>300: cuts.append((k+j)//2)
    k=j
  else: k+=1
cuts.append(len(e)); R=[]
for a,b in zip(cuts,cuts[1:]):
  d.start_utt(); d.process_raw(raw[a*320:b*320],full_utt=True); d.end_utt()
  for s in (d.seg() or []):
    w=re.sub(r'\(\d+\)','',s.word)
    if w[0] not in '<[': R.append((w,(a+s.start_frame)/100,(a+s.end_frame)/100))
A=[x for _,x in T]; B=[r[0] for r in R]; m=difflib.SequenceMatcher(None,A,B,autojunk=False)
print(len(A),len(B),'match',round(m.ratio(),4))
for op,i,j,p,q in m.get_opcodes():
  if op!='equal': print(op,f'v{T[min(i,len(T)-1)][0]+1}',A[i:j],'->',B[p:q],R[min(p,len(R)-1)][1])
at={}
for i,p,n in m.get_matching_blocks():
  for k in range(n): at[i+k]=R[p+k][1]

lost=max([j-i for op,i,j,p,q in m.get_opcodes() if (j-i)-(q-p)>=3] or [0])
if lost: sys.exit(f'STOP: {lost} words in a row are missing. Do not use this recording.')
st=[];pos=0
for v in V:
  n=len(re.findall(r"[A-Za-z\u00e6\u00c6']+",v)); hit=next((k for k in range(pos,pos+n) if k in at),None)
  if hit is None or hit-pos>2: sys.exit(f'Could not place verse {len(st)+1}')
  st.append(round(max(0,at[hit]-.06),2)); pos+=n
folder=os.path.join(OUT,book.replace(' ','')); os.makedirs(folder,exist_ok=True)
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',path,'-af','loudnorm=I=-18:TP=-2','-ar','24000','-ac','1','-c:a','aac','-b:a','48k','-movflags','+faststart',os.path.join(folder,f'{ch}.m4a')],check=True)
p=os.path.join(OUT,'index.json'); index=json.load(open(p)) if os.path.exists(p) else {}
index.setdefault(book,{})[str(ch)]=st+[round(len(raw)/32000,2)]
json.dump(index,open(p,'w'),separators=(',',':')); print(book,ch,len(st),'verses placed')
