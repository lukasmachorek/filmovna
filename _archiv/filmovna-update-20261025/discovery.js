import {jellyfinHeaders,jellyfinHttpError} from './providers.js';

async function mapLimit(values, fn, concurrency=3) {
  const output=new Array(values.length);let next=0;
  await Promise.all(Array.from({length:Math.min(concurrency,values.length)},async()=>{while(next<values.length){const i=next++;output[i]=await fn(values[i],i);}}));
  return output;
}
export function jellyfinMovies(items) {
  const seen=new Set();
  return items.filter(x=>x.Type==='Movie'||!x.Type).map(item=>{
    const id=Number(Object.entries(item.ProviderIds||{}).find(([key])=>key.toLowerCase()==='tmdb')?.[1]);
    return {tmdbId:Number.isSafeInteger(id)&&id>0?id:null,title:String(item.Name||''),year:Number(item.ProductionYear)||null,genres:item.Genres||[]};
  }).filter(movie=>{const key=movie.tmdbId||`${movie.title.toLowerCase()}|${movie.year}`;if(seen.has(key))return false;seen.add(key);return true;});
}
export function rankMovies(candidates, seeds, preferences, owned, genreNames={}, today=new Date().toISOString().slice(0,10)) {
  const excluded=new Set([...owned.map(m=>m.tmdbId),...preferences.map(p=>p.movie.tmdbId)]);
  const ownedTitles=new Set(owned.map(m=>`${m.title.toLocaleLowerCase('cs')}|${m.year}`));
  const weights=new Map();
  for(const seed of seeds)for(const id of seed.movie.genreIds||[])weights.set(id,(weights.get(id)||0)+seed.weight);
  for(const pref of preferences.filter(p=>p.status==='dismissed'))for(const id of pref.movie.genreIds||[])weights.set(id,(weights.get(id)||0)-0.65);
  const unique=new Map();
  for(const entry of candidates){
    const m=entry.movie;
    if(!Number.isSafeInteger(m.tmdbId)||!m.title||!m.year||m.adult||m.releaseDate>today||excluded.has(m.tmdbId)||ownedTitles.has(`${m.title.toLocaleLowerCase('cs')}|${m.year}`))continue;
    const old=unique.get(m.tmdbId);
    if(old){old.references.push(...entry.references);continue;}
    unique.set(m.tmdbId,{...m,references:[...entry.references]});
  }
  const scored=[...unique.values()].map(m=>{
    const references=[...m.references].sort((a,b)=>b.weight-a.weight);
    const affinity=(m.genreIds||[]).reduce((sum,id)=>sum+Math.sign(weights.get(id)||0)*Math.log1p(Math.abs(weights.get(id)||0)),0);
    const quality=(m.rating||0)*Math.min(1,(m.voteCount||0)/200)/10;
    const score=affinity*1.4+references.reduce((sum,r)=>sum+r.weight,0)+quality+Math.log1p(m.popularity||0)*0.12;
    const topGenre=[...(m.genreIds||[])].sort((a,b)=>(weights.get(b)||0)-(weights.get(a)||0))[0];
    const reason=references[0]?`Podle filmu ${references[0].title}${references[0].source==='saved'?' z uložených':' v Jellyfinu'}`:(weights.get(topGenre)>0&&genreNames[topGenre]?`Podle tvého zájmu o žánr ${genreNames[topGenre]}`:'Oblíbené na TMDB');
    const {references:ignored,...movie}=m;return {movie:{...movie,genreNames:(m.genreIds||[]).map(id=>genreNames[id]).filter(Boolean),reason},score};
  });
  const result=[],usedGenres=new Map();
  while(scored.length&&result.length<60){
    scored.sort((a,b)=>(b.score-(usedGenres.get(b.movie.genreIds?.[0])||0)*0.7)-(a.score-(usedGenres.get(a.movie.genreIds?.[0])||0)*0.7)||a.movie.tmdbId-b.movie.tmdbId);
    const chosen=scored.shift().movie;result.push(chosen);const g=chosen.genreIds?.[0];usedGenres.set(g,(usedGenres.get(g)||0)+1);
  }
  return result;
}

export class Discovery {
  constructor(store,tmdb,fetcher=fetch){this.store=store;this.tmdb=tmdb;this.fetcher=fetcher;this.cache=store.get('discoveryCache',{});this.pending=new Map();this.libraryPending=null;}
  async cached(key,loader,ttl=86400000){
    const item=this.cache[key];if(item&&Date.now()-item.at<ttl)return item.value;
    if(this.pending.has(key))return this.pending.get(key);
    const task=(async()=>{const value=await loader();this.cache[key]={at:Date.now(),value};const entries=Object.entries(this.cache).sort((a,b)=>b[1].at-a[1].at).slice(0,180);this.cache=Object.fromEntries(entries);this.store.set('discoveryCache',this.cache);return value;})();
    this.pending.set(key,task);try{return await task;}finally{this.pending.delete(key);}
  }
  movie(id){return this.cached(`movie:${id}`,()=>this.tmdb.movie(id),7*86400000);}
  async library(force=false){
    const config=this.store.get('config',{}),key=this.store.secret('jellyfinKey');
    if(!config.jellyfinUrl||!key)return {movies:[],configured:false,syncedAt:null,warning:'Pro doporučení podle knihovny připoj Jellyfin v Nastavení.'};
    const saved=this.store.get('jellyfinDiscovery',null);
    if(!force&&saved?.url===config.jellyfinUrl&&Date.now()-Date.parse(saved.syncedAt)<900000)return {...saved,configured:true,warning:''};
    if(this.libraryPending)return this.libraryPending;
    this.libraryPending=(async()=>{
      try{
        const items=[];let total=0;
        do{
          const query=new URLSearchParams({Recursive:'true',IncludeItemTypes:'Movie',Fields:'Genres,ProviderIds,DateCreated',EnableImages:'false',EnableUserData:'false',Limit:'200',StartIndex:String(items.length),SortBy:'DateCreated',SortOrder:'Descending'});
          const response=await this.fetcher(`${config.jellyfinUrl}/Items?${query}`,{headers:jellyfinHeaders(key),redirect:'manual',signal:AbortSignal.timeout(15000)});
          if(!response.ok){await response.body?.cancel();throw new Error(jellyfinHttpError(response.status));}
          const page=await response.json();if(!Array.isArray(page.Items))throw new Error('Jellyfin nevrátil platnou knihovnu.');
          total=Number(page.TotalRecordCount)||0;items.push(...page.Items);if(!page.Items.length)break;
        }while(items.length<total&&items.length<5000);
        const result={url:config.jellyfinUrl,movies:jellyfinMovies(items),syncedAt:new Date().toISOString(),configured:true,warning:total>items.length?'Knihovna je větší než 5 000 filmů; načtena je její nejnovější část.':''};
        this.store.set('jellyfinDiscovery',result);return result;
      }catch(error){
        const fallback=saved?.url===config.jellyfinUrl?saved:{movies:[],syncedAt:null};
        return {...fallback,configured:true,warning:`Knihovnu se nepodařilo obnovit. ${fallback.syncedAt?'Používám poslední načtené údaje. ':''}${error instanceof TypeError||error.name==='TimeoutError'?'Jellyfin neodpovídá.':error.message}`};
      }
    })();try{return await this.libraryPending;}finally{this.libraryPending=null;}
  }
  async feed(page=1,force=false){
    if(!this.store.secret('tmdbToken'))throw new Error('Pro objevování filmů připoj TMDB v Nastavení.');
    const library=await this.library(force),preferences=this.store.preferences();
    const saved=preferences.filter(p=>p.status==='saved');
    const chosen=[];const seen=new Set();
    for(const entry of [...saved.slice(0,4).map(p=>({id:p.movie.tmdbId,source:'saved',weight:3})),...library.movies.filter(m=>m.tmdbId).slice(0,12).map(m=>({id:m.tmdbId,source:'jellyfin',weight:1}))]){
      if(!seen.has(entry.id)){chosen.push(entry);seen.add(entry.id);}if(chosen.length===8)break;
    }
    const warnings=[];
    const safe=async(fn,fallback)=>{try{return await fn();}catch(error){warnings.push(error.message);return fallback;}};
    const seeds=(await mapLimit(chosen,async entry=>{const movie=await safe(()=>this.movie(entry.id),null);return movie?{...entry,movie}:null;})).filter(Boolean);
    const genreData=await safe(()=>this.cached('genres',()=>this.tmdb.request('/genre/movie/list')), {genres:[]});
    const genres=Object.fromEntries(genreData.genres.map(g=>[g.id,g.name]));
    const pools=await mapLimit(seeds,async seed=>{
      const data=await safe(()=>this.cached(`recommend:${seed.id}:${page}`,()=>this.tmdb.request(`/movie/${seed.id}/recommendations?page=${page}`)),{results:[]});
      return (data.results||[]).map((m,index)=>({movie:this.tmdb.format(m),references:[{title:seed.movie.title,source:seed.source,weight:seed.weight*3/(1+index/8)}]}));
    });
    const popular=await safe(()=>this.cached(`popular:${page}`,()=>this.tmdb.request(`/discover/movie?include_adult=false&include_video=false&sort_by=popularity.desc&vote_count.gte=100&page=${page}`)),{results:[]});
    const candidates=[...pools.flat(),...(popular.results||[]).map(m=>({movie:this.tmdb.format(m),references:[]}))];
    if(!candidates.length)throw new Error(warnings[0]||'Filmy se nepodařilo načíst. Zkus to znovu.');
    const movies=rankMovies(candidates,seeds,preferences,library.movies,genres);
    return {movies,page,library:{count:library.movies.length,identified:library.movies.filter(m=>m.tmdbId).length,syncedAt:library.syncedAt,configured:library.configured},savedCount:saved.length,warning:[library.warning,warnings.length?'Část doporučení se nepodařila načíst. Zobrazuji dostupné filmy.':''].filter(Boolean).join(' '),personalized:seeds.length>0};
  }
}
