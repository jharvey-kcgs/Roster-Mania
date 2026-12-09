import csv,glob,re,json,collections,math,statistics,sys
U='/mnt/user-data/uploads/'
files={int(re.search(r'(20\d\d)_LoL',f).group(1)):f for f in glob.glob(U+'*LoL_esports_match_data*.csv')}
REG={'NA LCS':'NA','LCS':'NA','LTA N':'NA','EU LCS':'EU','LEC':'EU','LCK':'KR','LPL':'CN','CBLOL':'BR','LTA S':'BR',
     'LCP':'LCP','PCS':'LCP','LMS':'LCP','VCS':'LCP','LJL':'LCP','TCL':'IGNORE','LCL':'IGNORE','LLA':'IGNORE','OPL':'IGNORE'}
POS={'top':'Top','jng':'Jungle','mid':'Mid','bot':'ADC','sup':'Support'}
# hand overrides where the CSV has no domestic rows for the team (checked by name)
OVR={}
if len(sys.argv)>1: OVR=json.load(open(sys.argv[1]))
def f(x):
    try: return float(x)
    except: return None
res={}; flags=[]
for y in sorted(files):
    games=collections.defaultdict(dict)   # team -> gameid -> (date,result)
    wl=collections.defaultdict(lambda: collections.defaultdict(lambda: collections.defaultdict(int))) # team->pos->player->games
    dom=collections.defaultdict(collections.Counter)
    stat=collections.defaultdict(lambda: collections.defaultdict(list)) # (player,pos)->stat->list
    sums=collections.defaultdict(lambda: collections.Counter())
    for r in csv.DictReader(open(files[y],encoding='utf-8',errors='replace')):
        lg=r['league']; t=r['teamname']
        if lg in REG and lg!='WLDs' and t and r['position']=='team': dom[t][lg]+=1
        if lg=='WLDs' and r['position']=='team': games[t][r['gameid']]=(r['date'],r['result'])
        if r['position'] not in POS: continue
        if lg=='WLDs': wl[t][POS[r['position']]][r['playername']]+=1
        if lg in REG or lg=='WLDs':
            key=(r['playername'],POS[r['position']])
            s=stat[key]
            for c,n in (('golddiffat15','gd15'),('csdiffat15','csd15'),('dpm','dpm'),('damageshare','dmg'),('vspm','vspm')):
                v=f(r[c]); 
                if v is not None: s[n].append(v)
            k,d,a,tk,td=(f(r[c]) for c in('kills','deaths','assists','teamkills','teamdeaths'))
            if None not in (k,d,a,tk,td):
                z=sums[key]; z['g']+=1; z['k']+=k; z['d']+=d; z['a']+=a; z['tk']+=tk; z['td']+=td
    # ---- composites per (player,role)
    def comp_raw(key):
        s=stat[key]; z=sums[key]; v={}
        for n in ('gd15','csd15','dpm','dmg','vspm'):
            if s[n]: v[n]=sum(s[n])/len(s[n])
        if z['g']:
            v['kda']=(z['k']+z['a'])/max(z['d'],1); v['kp']=(z['k']+z['a'])/max(z['tk'],1)
            v['ast']=z['a']/z['g']; v['dsh']=-z['d']/max(z['td'],1)
        return v
    RECIPE={'Top':['gd15','csd15','dpm','dmg','kda'],'Jungle':['kp','gd15','dpm','kda'],'Mid':['gd15','dpm','dmg','kda','kp'],
            'ADC':['dpm','dmg','gd15','kda'],'Support':['kp','vspm','ast','dsh']}
    raws={k:comp_raw(k) for k in stat}
    gcount={k:sums[k]['g'] for k in stat}
    pop={}
    for role,names in RECIPE.items():
        keys=[k for k in raws if k[1]==role and gcount[k]>=10]
        mu={};sd={}
        for n in names:
            vals=[raws[k][n] for k in keys if n in raws[k]]
            if len(vals)>=8: mu[n]=statistics.mean(vals); sd[n]=statistics.pstdev(vals) or 1
        pop[role]=(mu,sd,keys)
    def composite(key):
        role=key[1]; mu,sd,_=pop[role]; zs=[(raws[key][n]-mu[n])/sd[n] for n in RECIPE[role] if n in mu and n in raws[key]]
        if not zs: return None
        n=gcount[key]; return statistics.mean(zs)*n/(n+10)
    comps={}
    for role in RECIPE:
        comps[role]=sorted(c for c in (composite(k) for k in pop[role][2]) if c is not None)
    def rating(key):
        c=composite(key)
        if c is None: return None
        arr=comps[key[1]]; below=sum(1 for x in arr if x<c); eq=sum(1 for x in arr if x==c)
        p=(below+eq/2)/len(arr)
        return 60+39*p
    # ---- Worlds team facts
    last={t:max(d for d,_ in g.values()) for t,g in games.items()}
    order=sorted(last,key=lambda t:last[t],reverse=True)
    allg=[(d,t,res_) for t,g in games.items() for _,(d,res_) in g.items()]
    fin_d=max(allg)[0]
    final=[(t,res_) for d,t,res_ in allg if d==fin_d]
    champ=[t for t,r_ in final if r_=='1']; fnl=[t for t,r_ in final if r_=='0']
    top8=order[:8]
    main=set(order[:16]) if len(order)>=16 else set(order)
    def finish(t):
        if champ and t==champ[0]: return 'Champion'
        if fnl and t==fnl[0]: return 'Finalist'
        if t in order[2:4]: return 'Semifinals'
        if t in top8: return 'Quarterfinals'
        if t in main: return 'Swiss' if y>=2023 else 'Groups'
        return 'PlayIns'
    BONUS={'Champion':3,'Finalist':2,'Semifinals':1,'Quarterfinals':1}
    out={}
    for t in games:
        d=dom.get(t); lg=d.most_common(1)[0][0] if d else None
        region=REG.get(lg) if lg else OVR.get(f'{y}|{t}')
        if region is None:
            flags.append(f'{y} {t}: region unknown (no domestic rows)'); region='UNKNOWN'
        if region=='IGNORE': continue
        fin=finish(t); starters=[]
        for role in ('Top','Jungle','Mid','ADC','Support'):
            c=wl[t][role]; tot=sum(c.values()); best=max(c,key=c.get)
            rt=rating(( best,role)) if (best,role) in raws else None
            note=None
            if rt is None: flags.append(f'{y} {t}: no rating for {best} ({role})')
            else: rt=min(99,round(rt+BONUS.get(fin,0)))
            if gcount.get((best,role),0)<10: note='low sample'
            if c[best]/tot<0.75: note=(note+'; ' if note else '')+'subs at Worlds: '+', '.join(f'{p} {n}' for p,n in c.items() if p!=best)
            pl={'username':best,'role':role,'rating':rt}
            if note: pl['note']=note
            starters.append(pl)
        tid=re.sub(r'[^a-z0-9]+','-',t.lower()).strip('-')
        out.setdefault(region,{})[tid]={'name':t,'league':lg or '', 'worldsFinish':fin,'logo':f'{y}/{tid}.png','players':starters}
    res[str(y)]=out
    print(y,len(games),'teams;',sum(len(v) for v in out.values()),'kept; champ',champ,'finalist',fnl,file=sys.stderr)
json.dump({'schemaVersion':1,'lastUpdated':'2026-12-08','years':res},open('worlds-teams.generated.json','w'),indent=2,ensure_ascii=False)
open('flags.txt','w').write('\n'.join(flags))
print(len(flags),'flags')
