import {color, pockets, limits, replayDozens, shadowDecision, wheelOrder} from './motor106.mjs';
import {VERSION, INITIAL_BANK, TARGET, groupRules, replayLab} from './lab.mjs';
import {observerBatches, restoreRotorRecords, describeRotor, timeBetweenEntries} from './rotor.mjs';
const cls = color;
const $=id=>document.getElementById(id);
const KEY='ruletero-e-v110-lab-ausentes-session';
const ARCHIVE_KEY=KEY+'-archive';
const RULES=11001;
let session=null,result=null;
let observerChoices=[];
const text=(id,v)=>$(id).textContent=v;
const node=(tag,value,cl)=>{
  const e=document.createElement(tag);
  e.textContent=value;
  if(cl)e.className=cl;
  return e;
};
const put=(id,items)=>$(id).replaceChildren(...items);
const stamp=()=>new Date().toISOString();
const validStamp=s=>typeof s==='string'&&!Number.isNaN(Date.parse(s));
function save(){
  try{localStorage.setItem(KEY,JSON.stringify(session));$('status').hidden=true;}
  catch{ $('status').hidden=false;text('status','Error de guardado. Exporta un respaldo.');}
}
function validate(raw){
  if(!raw||!Object.hasOwn(wheelOrder,raw.mode)||typeof raw.machine!=='string'||!raw.machine.trim()||
    !Array.isArray(raw.hist)||raw.hist.some(n=>!pockets(raw.mode).includes(n)))throw Error('Respaldo inválido.');
  if(Array.isArray(raw.wheelOrder)&&raw.wheelOrder.join(',')!==wheelOrder[raw.mode].join(','))
    throw Error('El orden de rueda del respaldo no corresponde a esta versión.');
  const times=Array.isArray(raw.spinTimes)?raw.spinTimes:raw.rows?.map(row=>row.recordedAt)??[];
  const rotorRecords=raw.rotorMeasurements??raw.rows?.map(row=>row.rotor?.registro??null);
  return {
    mode:raw.mode,machine:raw.machine.trim(),hist:[...raw.hist],settings:limits,rules:RULES,version:VERSION,
    shadow:raw.shadow===true,neuralActive:raw.neuralActive===true,
    id:typeof raw.id==='string'?raw.id:(crypto.randomUUID?.()??String(Date.now())),
    startedAt:validStamp(raw.startedAt)?raw.startedAt:null,
    spinTimes:raw.hist.map((_,i)=>validStamp(times[i])?times[i]:null),
    rotorMeasurements:restoreRotorRecords(rotorRecords,raw.hist,raw.mode),
    corrections:Array.isArray(raw.corrections)?raw.corrections:[],
    source:raw.rules===RULES?raw.source??'captura_lab':raw.version??raw.source??'registro_importado',
  };
}
function init(){
  $('setup').hidden=!!session;$('work').hidden=!session;
  if(!session){
    $('neuralActive').checked=false;
    text('rotorCount','');return;
  }
  const numbers=pockets(session.mode);
  const keys=[];
  for(const n of numbers){
    const button=node('button',n,cls(n));
    if(n==='0'&&session.mode==='EU')button.style.gridColumn='span 3';
    if(n==='00')button.style.gridColumn='span 2';
    button.dataset.number=n;
    button.onclick=()=>{
      session.hist.push(n);session.spinTimes.push(stamp());session.rotorMeasurements.push(null);render();
    };
    keys.push(button);
  }
  put('keys',keys);render();
}
function render(){
  result=replayLab(session.hist,session.mode,{neuralActive:session.neuralActive});
  const {summaries:s,rows,pending,rules}=result;
  const {dozen,ausentes}=pending.proposals;
  const group=pending.ausentes;
  $('shadowMode').checked=session.shadow;
  $('shadowStats').hidden=!session.shadow;
  if(session.shadow){
    const shadow=replayDozens(session.hist,session.mode,limits,session.neuralActive?undefined:shadowDecision);
    text('shadowStats',(session.neuralActive?'Docena con regla 7/10':'Docena con red en sombra')+
      ' · Neto sin límite de caja '+shadow.net);
  }
  renderHistory();renderChips();
  $('undo').disabled=!session.hist.length;
  const next=(dozen?.exposure??0)+(ausentes?.exposure??0);
  const blocked=pending.blocked;
  $('cashNotice').hidden=!blocked;
  text('cashNotice',blocked?'Caja insuficiente en el giro '+blocked.spin+' · Disponibles '+blocked.cash+
    ' · Requeridas '+blocked.exposure+' fichas. Puedes seguir registrando giros.':'');
  text('pendingList',next?'Próximo giro · '+(dozen?'Docena, paso '+dozen.step+'/11':
    'Ausentes '+rules.start+'→'+rules.floor)+' · '+next+' fichas':'Próximo giro · Pasar');
  text('ausentesState',group.nums.length
    ? 'Ausentes '+rules.start+'→'+rules.floor+' · '+group.nums.join(', ')+
      ' · Pérdida pendiente '+group.losses+' fichas'+(dozen?' · En sombra':'')
    : 'Ausentes '+rules.start+'→'+rules.floor+' · Observación '+Math.min(rows.length,rules.warmup)+'/'+rules.warmup+
      (rows.length>=rules.warmup?' · Esperando candidatos':''));
  const metrics=[['Caja simulada',pending.cash],['Neto',s.combined.net],['Giros',rows.length],['Exposición',next]];
  put('ledger',metrics.map(([label,value])=>{
    const item=node('div','');item.append(node('b',value),node('small',label));return item;
  }));
  text('familyBalances','Neto docena '+s.dozen.net+' · Neto ausentes '+s.ausentes.net);
  text('engines',session.machine+' · '+session.mode+' · Exposición acumulada '+s.combined.exposure+
    ' · Capital mínimo ejecutado '+s.combined.capitalRequired+' · Retroceso '+s.combined.maxDrawdown+
    ' · Agotes docena '+s.dozen.exhaustions+' · Docenas con prioridad '+result.conflicts+
    ' · Aciertos ausentes en sombra '+result.shadowHits);
  const last=rows.at(-1);
  text('ops',last?'Giro '+last.spin+' · salió '+last.actual+' · Δ docena '+last.delta.dozen+
    ' · Δ ausentes '+last.delta.ausentes+' · Δ total '+last.delta.combined:'');
  const measured=session.rotorMeasurements.filter(Boolean).length;
  text('rotorCount',measured?measured+' giros con observaciones del rotor':'');
  save();
}
function renderHistory() {
  const history = $('history');
  const chips = session.hist.slice().reverse().map((number, index) => {
    const chip = node('span', number, cls(number));
    if (index === 0) chip.classList.add('latest');
    return chip;
  });
  put('history', chips);
  history.scrollLeft = 0;
}


function renderChips(){
  if(!session||!result)return;
  const board=$('tableboard').getBoundingClientRect();
  if(!board.width)return;
  const keys=new Map([...$('keys').children].map(key=>[key.dataset.number,key]));
  put('overlay',Object.entries(result.pending.stakes).map(([number,stake])=>{
    const rect=keys.get(number).getBoundingClientRect();
    const chip=node('span',String(stake),'simchip');
    chip.dataset.pocket=number;
    chip.style.left=(rect.right-board.left-16)+'px';
    chip.style.top=(rect.top+rect.height/2-board.top)+'px';
    chip.title='Pleno '+number+' · '+stake+' fichas';
    return chip;
  }));
}
window.addEventListener('resize',renderChips);
if(typeof ResizeObserver!=='undefined')new ResizeObserver(renderChips).observe($('tableboard'));
$('shadowMode').onchange=()=>{session.shadow=$('shadowMode').checked;render();};
$('start').onclick=()=>{
  try{
    const mode=$('mode').value,machine=$('machine').value,startedAt=stamp();
    session=validate({mode,machine,hist:[],rules:RULES,startedAt,neuralActive:$('neuralActive').checked});
    init();
  }catch(error){alert(error.message);}
};
$('undo').onclick=()=>{
  if(!session.hist.length)return;
  const rotor=session.rotorMeasurements.pop();
  session.corrections.push({spin:session.hist.length,removed:session.hist.pop(),
    recordedAt:session.spinTimes.pop(),correctedAt:stamp(),...(rotor?{rotor}:{})});
  render();
};
$('reset').onclick=()=>{
  if(!confirm('¿Nueva sesión? La actual quedará en Respaldos automáticos.'))return;
  try{archive(session);localStorage.setItem(KEY,'null');session=null;init();}
  catch(error){alert(error.message);}
};
function download(name,data,mime){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type:mime}));
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function exportSession(saved){
  const computed=replayLab(saved.hist,saved.mode,{neuralActive:saved.neuralActive});
  const {rotorMeasurements,...header}=saved;
  return {...header,exportedAt:stamp(),wheelOrder:[...wheelOrder[saved.mode]],
    parameters:{threshold:11,ausentes:groupRules(saved.mode),profitTarget:TARGET,priority:'docena',initialBank:INITIAL_BANK},
    rows:computed.rows.map(row=>({...row,recordedAt:saved.spinTimes[row.spin-1]??null,
      intervaloRegistroMs:timeBetweenEntries(saved.spinTimes,row.spin-1),rotor:describeRotor(rotorMeasurements[row.spin-1])})),
    summaries:computed.summaries,pending:computed.pending,stopped:computed.stopped,conflicts:computed.conflicts,
    shadowHits:computed.shadowHits};
}
const csv=rows=>rows.map(row=>row.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(',')).join('\n');
const name='RULETERO_E_V110_LAB_';
function exportJSON(saved){
  download(name+saved.id+'.json',JSON.stringify(exportSession(saved),null,2),'application/json');
}
$('json').onclick=()=>exportJSON(session);
$('csv').onclick=()=>download(name+'numeros.csv',csv([['giro','numero'],...session.hist.map((n,i)=>[i+1,n])]),'text/csv');
$('tech').onclick=()=>download(name+'tecnico.csv',csv([
  ['giro','hora_utc','resultado','familia','docena_propuesta','paso_docena','ausentes_propuestos',
    'fichas_ejecutadas_por_numero','coincidencia_familias','acierto_ausentes_en_sombra','perdida_ausentes_pendiente',
    'delta_docena','delta_ausentes','neto_combinado','caja','giro_corte_caja','intervalo_registro_ms'],
  ...result.rows.map(r=>[r.spin,session.spinTimes[r.spin-1],r.actual,r.family,
    r.requested.dozen?.nums.join(' '),r.requested.dozen?.step,r.requested.ausentes?.nums.join(' '),
    JSON.stringify(r.stakes),Boolean(r.requested.dozen&&r.requested.ausentes),r.shadowHit,r.lossesAfter,
    r.delta.dozen,r.delta.ausentes,r.balances.combined,r.cashAfter,r.stopped?.spin,
    timeBetweenEntries(session.spinTimes,r.spin-1)]),
]),'text/csv');
$('import').onclick=()=>$('file').click();
$('file').onchange=async()=>{
  try{
    const file=$('file').files[0];if(!file)return;
    const raw=await file.text();
    let next;
    if(file.name.toLowerCase().endsWith('.json'))next=validate(JSON.parse(raw));
    else{
      const lines=raw.trim().split(/\r?\n/);
      if(lines[0].replaceAll('"','')!=='giro,numero')throw Error('CSV no reconocido');
      const hist=lines.slice(1).map((line,i)=>{
        const [spin,number]=line.replaceAll('"','').split(',');
        if(Number(spin)!==i+1)throw Error('Cronología inválida');
        return number;
      });
      next=validate({mode:session.mode,machine:session.machine,hist,rules:RULES,source:'CSV importado',
        neuralActive:session.neuralActive});
    }
    if(confirm('¿Recalcular este historial con la V1.1.0? La sesión actual quedará archivada.')){
      archive(session);session=next;init();
    }
  }catch(error){alert(error.message);}
  finally{$('file').value='';}
};
function showObserverChoices(choices) {
  observerChoices=choices;
  $('rotorBatches').hidden=!choices.length;
  put('rotorBatch',choices.map((batch,index)=>{
    const item=node('option',batch.machine+' · Tanda '+batch.observation+' · '+(batch.hist.length-1)+' giros · '+new Date(batch.startedAt).toLocaleString('es-CL'));
    item.value=String(index);return item;
  }));
}
$('rotorFile').onchange=async()=>{
  const file=$('rotorFile').files[0];
  if(!file)return;
  try{
    showObserverChoices(observerBatches(JSON.parse(await file.text())));
    text('rotorStatus','Selecciona la tanda que quieres cargar.');
  }catch(error){
    showObserverChoices([]);text('rotorStatus',error.message);
  }finally{$('rotorFile').value='';}
};
$('loadRotor').onclick=()=>{
  try{
    const batch=observerChoices[Number($('rotorBatch').value)];
    if(!batch)return;
    const next=validate({...batch,rules:RULES,neuralActive:session?.neuralActive??$('neuralActive').checked});
    if(session?.hist.length&&!confirm('¿Cargar esta tanda como sesión nueva? La sesión actual quedará archivada.'))return;
    archive(session);session=next;init();
    text('rotorStatus','Tanda '+batch.observation+' cargada.');
  }catch(error){text('rotorStatus',error.message);}
};
const readArchives=()=>JSON.parse(localStorage.getItem(ARCHIVE_KEY)??'[]');
function archive(current){
  if(!current?.hist.length)return;
  const entries=readArchives().filter(item=>item.session.id!==current.id);
  entries.unshift({savedAt:stamp(),session:current});
  localStorage.setItem(ARCHIVE_KEY,JSON.stringify(entries));
  renderArchives();
}
function renderArchives(){
  try{
    const entries=readArchives();
    text('archiveStatus',entries.length?'':'Todavía no hay sesiones archivadas.');
    put('archives',entries.map(({session:saved,savedAt})=>{
      const row=node('section',saved.machine+' · '+saved.hist.length+' giros · '+new Date(savedAt).toLocaleString('es-CL'));
      const button=node('button','Descargar JSON');button.onclick=()=>exportJSON(saved);
      row.append(document.createElement('br'),button);return row;
    }));
  }catch(error){text('archiveStatus',error.message);}
}
renderArchives();
try{
  const saved=JSON.parse(localStorage.getItem(KEY)??'null');
  if(saved)session=validate(saved);
}catch(error){
  text('startupError','Error al recuperar: '+error.message);
  $('startupError').hidden=false;
  $('start').disabled=true;
}
init();
if('serviceWorker'in navigator&&(location.protocol==='https:'||location.hostname==='localhost')){
  navigator.serviceWorker.register('./sw.js').catch(console.warn);
}
