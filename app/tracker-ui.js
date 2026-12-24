export function mountTracker(root) {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let saving = false;
  const undo = [];
  const redo = [];
  const changeStatus = root.querySelector('[data-change-status]');

  function updateHistoryControls() {
    root.querySelector('[data-history-action="undo"]').disabled = saving || !undo.length;
    root.querySelector('[data-history-action="redo"]').disabled = saving || !redo.length;
  }

  function remember(change) {
    undo.push(change);
    redo.length = 0;
  }

  async function changeEntry(change, deleted, onSuccess, message, focus) {
    saving = true;
    updateHistoryControls();
    changeStatus.textContent = 'Updating entry…';
    try {
      const response = await fetch('/api/entries', {
        method:'PATCH',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:change.id,deleted}),
        ...options
      });
      const data = await response.json();
      if(!response.ok) throw new Error(data.error || 'Unable to update the entry.');
      records = data.entries;
      onSuccess();
      render();
      changeStatus.textContent = message;
    } catch (error) {
      if(!controller.signal.aborted) changeStatus.textContent = error instanceof Error ? error.message : 'Unable to update the entry.';
    } finally {
      saving = false;
      updateHistoryControls();
      if(!controller.signal.aborted) focus();
    }
  }
  const content = root.querySelector('#cw-notes-content');
  const balance = root.querySelector('#cw-notes-balance');
  const buyButton = root.querySelector('[data-buy]');
  const kids = ['Emerson','Annabelle'];
  const household = [...kids,'Charles','Sara'];
  const tennisTypes = {class:'Pass-based class', clinic:'Clinics', group:'Group event', private:'Private lesson', fee:'Miscellaneous fee'};
  const fitnessTypes = {class:'Pass-based class', paid:'Paid class', private:'Private session', fee:'Miscellaneous fee'};
  const pools = ['tennis','fitness'];
  const names = {tennis:'Tennis', social:'Event', dining:'Dining', fitness:'Fitness', buy:'Pass purchase'};
  const spendingKinds = {tennis:'Tennis charges',social:'Event',dining:'Dining',fitness:'Fitness'};
  let records = [];
  const today = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone:'America/Los_Angeles', year:'numeric', month:'2-digit', day:'2-digit'
  }).formatToParts(new Date()).map(({type,value})=>[type,value]));
  const initial = [today.year,today.month,today.day].join('-');
  const state = {view:'calendar', detail:null, day:initial, kind:'tennis', tennisType:'class', fitnessType:'class', pool:'tennis', message:''};
  const monthOf = day => day.slice(0,7);
  const localDate = day => new Date(day+'T12:00:00');
  const dateKey = d => [d.getFullYear(), d.getMonth()+1, d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
  const fmt = (d, options) => localDate(d).toLocaleDateString('en-US',options);
  const monthName = month => fmt(month+'-01',{month:'long',year:'numeric'});
  const moneyFormat = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
  const money = cents => moneyFormat.format(cents/100);
  const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const poolOf = r => r.kind==='buy' ? (r.pool??'tennis') : r.kind;
  const passChange = r => r.kind==='buy' ? r.count : pools.includes(r.kind) && r.cents===undefined ? -(r.people?.length??0) : 0;
  const passesThrough = (day,pool) => records.filter(r=>r.date<=day && poolOf(r)===pool).reduce((total,r)=>total+passChange(r),0);
  const monthEntries = m => records.filter(r=>monthOf(r.date)===m).sort((a,b)=>a.date.localeCompare(b.date));
  const spend = (items,kind) => items.filter(r=>!kind || poolOf(r)===kind).reduce((total,r)=>total+(r.cents??0),0);
  const metrics = items => '<dl class="cw-metrics">'+Object.entries(spendingKinds).map(([kind,label])=>
    '<div class="cw-spend cw-'+kind+'"><dt>'+label+'</dt><dd>'+money(spend(items,kind))+'</dd></div>'
  ).join('')+'<div class="cw-spend cw-total"><dt>Total</dt><dd>'+money(spend(items))+'</dd></div></dl>';
  function rows(items, inLedger=false) {
    if(!items.length) return '<div class="cw-label">No entries to show.</div>';
    let running = 0;
    return '<ul class="cw-list">'+items.map(r=>{
      running += r.cents??0;
      const label = escape(r.kind==='buy' ? names[poolOf(r)]+' pass purchase' : r.name??(r.kind==='fitness' ? fitnessTypes[r.type] : tennisTypes[r.type])??(r.kind==='tennis'?tennisTypes.class:names[r.kind]));
      const details = [inLedger?fmt(r.date,{month:'short',day:'numeric'}):'',r.people?.join(', ')].filter(Boolean).join(' · ');
      const delta = passChange(r);
      const amount = r.cents!==undefined ? money(r.cents)+(delta>0?' · +'+delta+' passes':'') : (delta>0?'+':'−')+Math.abs(delta)+' '+(Math.abs(delta)===1?'pass':'passes');
      const subtotal = inLedger && r.cents!==undefined ? '<br><span class="cw-label">Running '+money(running)+'</span>' : '';
      return '<li><span><span class="cw-'+r.kind+'">'+label+'</span>'+(details?'<br><span class="cw-label">'+escape(details)+'</span>':'')+(r.note?'<br><span class="cw-label cw-note">'+escape(r.note)+'</span>':'')+'</span><span class="cw-amount">'+amount+subtotal+'<br><button type="button" class="cw-delete" data-delete-id="'+escape(r.id)+'" aria-label="Delete '+label+' on '+fmt(r.date,{month:'short',day:'numeric'})+'">Delete</button></span></li>';
    }).join('')+'</ul>';
  }
  function calendarGrid(month) {
    const first = localDate(month+'-01');
    const count = new Date(first.getFullYear(),first.getMonth()+1,0).getDate();
    let cells = ['Su','Mo','Tu','We','Th','Fr','Sa'].map(d=>'<span class="cw-label">'+d+'</span>').join('')+'<span></span>'.repeat(first.getDay());
    for(let day=1;day<=count;day++){
      const key = month+'-'+String(day).padStart(2,'0');
      const kinds = [...new Set(records.filter(r=>r.date===key).map(r=>r.kind))];
      const label = fmt(key,{weekday:'long',month:'long',day:'numeric'})+(kinds.length?', '+kinds.map(k=>names[k]).join(', '):'');
      cells += '<button type="button" class="cursor-interaction" data-day="'+key+'" aria-pressed="'+(key===state.day)+'" aria-label="'+label+'">'+day+'<span class="cw-dots" aria-hidden="true">'+kinds.map(k=>'<span class="cw-dot cw-'+k+'"></span>').join('')+'</span></button>';
    }
    return '<div class="cw-grid">'+cells+'</div>';
  }
  function entryForm() {
    const typeButtons = Object.entries(names).map(([kind,name])=>'<button type="button" class="cursor-interaction" data-kind="'+kind+'" aria-pressed="'+(state.kind===kind)+'">'+name+'</button>').join('');
    const amount = '<label class="cw-field">Amount paid ($)<input name="amount" type="number" inputmode="decimal" required min="0" max="99999.99" step="0.01" placeholder="0.00"></label>';
    const peoplePicker = (people,legend)=>'<fieldset><legend>'+legend+'</legend>'+people.map(person=>'<label class="cw-person"><input type="checkbox" name="person" value="'+person+'"> '+person+'</label>').join('')+'</fieldset>';
    let fields;
    if(pools.includes(state.kind)){
      const isTennis=state.kind==='tennis';
      const typeField=isTennis?'tennisType':'fitnessType';
      const options = Object.entries(isTennis?tennisTypes:fitnessTypes).map(([type,label])=>'<option value="'+type+'"'+(state[typeField]===type?' selected':'')+'>'+label+'</option>').join('');
      fields='<label class="cw-field">'+names[state.kind]+' activity<select name="'+typeField+'">'+options+'</select></label>';
      fields+=state[typeField]==='class'
        ? peoplePicker(isTennis?kids:household,'Who attended?')+'<span class="cw-label" data-pass-use>One pass per attendee</span>'
        : amount+peoplePicker(household,'Who was it for? (optional)');
    }else if(state.kind==='buy') fields='<label class="cw-field">Pass category<select name="pool">'+pools.map(pool=>'<option value="'+pool+'"'+(state.pool===pool?' selected':'')+'>'+names[pool]+'</option>').join('')+'</select></label>'+amount+'<label class="cw-field">Passes purchased<input type="number" inputmode="numeric" required name="count" min="1" max="999" step="1"></label>';
    else fields=(state.kind==='fitness'?'':'<label class="cw-field">'+(state.kind==='dining'?'Dining occasion':'Event name')+'<input name="name" required maxlength="70" placeholder="'+(state.kind==='dining'?'Holiday Dinner':'Bingo')+'"></label>')+amount;
    if(pools.includes(state.kind) || state.kind==='buy'){
      fields+='<label class="cw-field">Note (optional)<textarea name="note" rows="2" maxlength="300"></textarea></label>';
    }
    return '<div class="cw-actions" aria-label="Activity type">'+typeButtons+'</div><form class="cw-form">'+fields+'<div class="cw-actions"><button class="cw-primary cursor-interaction" type="submit">'+(state.kind==='buy'?'Save purchase':'Save activity')+'</button></div></form><p class="cw-status" role="status">'+escape(state.message)+'</p>';
  }
  function monthNav() {
    return '<div class="cw-actions"><button type="button" data-move="-1" aria-label="Previous month">Previous</button><button type="button" data-move="1" aria-label="Next month">Next</button></div>';
  }
  function calendar() {
    const month = monthOf(state.day);
    const dayName = fmt(state.day,{weekday:'short',month:'short',day:'numeric'});
    const items = monthEntries(month);
    const throughDate = items.filter(r=>r.date<=state.day);
    return '<div class="cw-main cw-columns"><div class="cw-stack"><section class="cw-panel"><div class="cw-bar"><h2>'+monthName(month)+'</h2>'+monthNav()+'</div>'+calendarGrid(month)+'</section><section class="cw-panel" aria-live="polite"><h3>'+ (month<monthOf(initial)?'Month-end spending':'Monthly spending so far')+'</h3>'+metrics(items)+'<p class="cw-label cw-limit">Running through '+dayName+' · <strong>'+money(spend(throughDate))+'</strong></p></section></div><div class="cw-stack"><section class="cw-panel"><div class="cw-bar"><h2>'+dayName+'</h2></div>'+entryForm()+'</section><section class="cw-panel"><h3>On this date</h3>'+rows(items.filter(r=>r.date===state.day))+'</section></div></div>';
  }
  function categoryRollup(items) {
    const datesFor = entries => {
      const occurrences = new Map();
      for(const entry of entries) occurrences.set(entry.date,(occurrences.get(entry.date)??0)+1);
      return [...occurrences].map(([day,count])=>
        '<span class="cw-day-label"><time datetime="'+day+'">'+fmt(day,{month:'short',day:'numeric'})+'</time>'+
        (count>1?' <span aria-label="'+count+' entries">×'+count+'</span>':'')+'</span>'
      ).join(' ')||'—';
    };
    const line = (kind,label,entries,value) => '<div><dt class="cw-spend-label cw-'+kind+'">'+label+'</dt><dd class="cw-label">'+datesFor(entries)+'</dd><dd class="cw-rollup-value">'+value+'</dd></div>';
    const spendingRows = Object.entries(spendingKinds).map(([kind,label])=>{
      const entries = items.filter(r=>poolOf(r)===kind && r.kind!=='buy' && r.cents!==undefined);
      return line(kind,label,entries,money(spend(entries)));
    }).join('');
    return '<dl class="cw-rollups">'+spendingRows+pools.map(pool=>{
      const classes=items.filter(r=>r.kind===pool && passChange(r)<0);
      const purchases=items.filter(r=>r.kind==='buy' && poolOf(r)===pool);
      return line(pool,names[pool]+' classes',classes,-classes.reduce((sum,r)=>sum+passChange(r),0)+' passes used')+line('buy',names[pool]+' pass purchases',purchases,money(spend(purchases))+' · '+purchases.reduce((sum,r)=>sum+passChange(r),0)+' passes added');
    }).join('')+'</dl>';
  }
  function ledger() {
    const month = monthOf(state.day);
    const items = monthEntries(month);
    if(state.detail) {
      return '<div class="cw-main"><section class="cw-panel"><div class="cw-bar"><h2>'+monthName(month)+' · Daily detail</h2><button type="button" data-back>Back to monthly summary</button></div>'+rows(items,true)+'</section></div>';
    }
    const current = month>=monthOf(initial);
    return '<div class="cw-main"><section class="cw-panel"><div class="cw-bar"><h2>'+monthName(month)+'</h2>'+monthNav()+'</div><div class="cw-bar"><span class="cw-label">'+(current?'Spending so far':'Month-end total')+' · <strong>'+money(spend(items))+'</strong></span><button type="button" data-detail="'+month+'">Daily detail</button></div>'+categoryRollup(items)+'<p class="cw-label cw-limit">'+pools.map(pool=>names[pool]+': '+passesThrough(month+'-31',pool)+' passes').join(' · ')+' '+(current?'left so far':'at month end')+'</p></section></div>';
  }
  function render() {
    balance.innerHTML = pools.map(pool=>'<span>'+names[pool]+': <strong>'+passesThrough('9999-12-31',pool)+'</strong> passes left</span>').join('<br>');
    root.querySelectorAll('[data-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.view===state.view)));
    buyButton.setAttribute('aria-pressed',String(state.view==='calendar' && state.kind==='buy'));
    content.innerHTML = state.view==='calendar' ? calendar() : ledger();
    updateHistoryControls();
  }
  root.addEventListener('click',event=>{
    if(saving || !loaded) return;
    const button=event.target.closest('button');
    if(!button) return;
    const {day,kind,move,view,detail,back,deleteId,historyAction}=button.dataset;
    if(button===buyButton){
      state.view='calendar';
      state.detail=null;
      state.kind='buy';
      state.message='';
      render();
      content.querySelector('[name="count"]').focus();
      return;
    }
    if(deleteId){
      const change = {id:deleteId,deleted:true};
      void changeEntry(change,true,()=>remember(change),'Entry deleted.',()=>{
        const undoButton=root.querySelector('[data-history-action="undo"]');
        (button.isConnected?button:undoButton).focus();
      });
      return;
    }
    if(historyAction){
      const from = historyAction==='undo' ? undo : redo;
      const to = historyAction==='undo' ? redo : undo;
      const change = from.at(-1);
      if(!change) return;
      const deleted = historyAction==='undo' ? !change.deleted : change.deleted;
      void changeEntry(change,deleted,()=>{from.pop();to.push(change);},deleted?'Entry removed.':'Entry restored.',()=>{
        const next = root.querySelector('[data-history-action="'+(historyAction==='undo'?'redo':'undo')+'"]');
        (button.disabled?next:button).focus();
      });
      return;
    }
    if(!day && !kind && !move && !view && !detail && back===undefined) return;
    const previousDetail=state.detail;
    state.message='';
    if(day) state.day=day;
    if(kind) state.kind=kind;
    if(view) {state.view=view;state.detail=null;}
    if(detail) state.detail=detail;
    if(back!==undefined) state.detail=null;
    if(move){
      const d=localDate(monthOf(state.day)+'-01');
      d.setMonth(d.getMonth()+Number(move));
      state.day=dateKey(d);
    }
    render();
    if(detail) content.querySelector('[data-back]').focus();
    else if(back!==undefined) content.querySelector('[data-detail="'+previousDetail+'"]').focus();
    else if(!view){
      const field = day?'day':kind?'kind':'move';
      content.querySelector('[data-'+field+'="'+button.dataset[field]+'"]')?.focus();
    }
  }, options);
  content.addEventListener('change',event=>{
    if(saving) return;
    if(event.target.name==='pool'){state.pool=event.target.value;return;}
    if(['tennisType','fitnessType'].includes(event.target.name)){
      const typeField=event.target.name;
      state[typeField]=event.target.value;
      state.message='';
      render();
      content.querySelector('[name="'+typeField+'"]').focus();
      return;
    }
    const passUse=content.querySelector('[data-pass-use]');
    if(event.target.name!=='person' || !passUse) return;
    const selected = new FormData(event.target.form).getAll('person').length;
    passUse.textContent = selected ? selected+' '+names[state.kind].toLowerCase()+' '+(selected===1?'pass':'passes')+' will be used' : 'One pass per attendee';
  }, options);
  content.addEventListener('submit',async event=>{
    event.preventDefault();
    if(saving) return;
    const fields = new FormData(event.target);
    const entry = {date:state.day,kind:state.kind};
    const error = text => {content.querySelector('.cw-status').textContent=text;};
    if(pools.includes(state.kind)){
      entry.type=state[state.kind+'Type'];
      entry.people=fields.getAll('person');
    }
    if(pools.includes(state.kind) && entry.type==='class'){
      if(!entry.people.length) return error('Select who attended.');
    }else{
      if(state.kind==='buy'){
        entry.pool=fields.get('pool');
        entry.count=Number(fields.get('count'));
        if(!Number.isInteger(entry.count)||entry.count<1||entry.count>999) return error('Enter a whole number of passes.');
      }
      const needsName=state.kind==='social' || state.kind==='dining';
      if(needsName) entry.name = (fields.get('name')||'').trim();
      const amount = fields.get('amount');
      if(needsName && !entry.name) return error('Enter a name.');
      if(amount===null || !/^\d*(?:\.\d{1,2})?$/.test(amount) || amount==='' || Number(amount)>99999.99) return error('Enter a valid dollar amount.');
      entry.cents = Math.round(Number(amount)*100);
    }
    if(pools.includes(state.kind) || state.kind==='buy'){
      const note=(fields.get('note')||'').trim();
      if(note) entry.note=note;
    }
    const fingerprint = JSON.stringify(entry);
    if (pendingEntry?.fingerprint !== fingerprint) {
      pendingEntry = { fingerprint, id: crypto.randomUUID() };
    }
    const button = event.submitter ?? content.querySelector('button[type=submit]');
    const fieldControls = Array.from(event.target.elements).filter(control=>!control.disabled);
    error('Saving…');
    saving = true;
    updateHistoryControls();
    fieldControls.forEach(control=>{control.disabled=true;});
    try {
      const response = await fetch('/api/entries', {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({...entry,id:pendingEntry.id}),
        ...options
      });
      const data = await response.json();
      if(!response.ok) throw new Error(data.error || 'The entry could not be saved.');
      records = data.entries;
      remember({id:pendingEntry.id,deleted:false});
      pendingEntry = null;
      state.message = state.kind==='buy' ? 'Purchase saved.' : 'Activity saved.';
      render();
      content.querySelector('button[type=submit]').focus();
    } catch (failure) {
      if(!controller.signal.aborted){
        error(failure instanceof Error ? failure.message : 'Unable to save. Try again.');
        fieldControls.forEach(control=>{control.disabled=false;});
        button?.focus();
      }
    } finally {
      saving = false;
      updateHistoryControls();
    }
  }, options);

  let loaded = false;
  let pendingEntry = null;
  fetch('/api/entries', options).then(async response=>{
    const data = await response.json();
    if(!response.ok) throw new Error(data.error || 'Could not load entries.');
    records=data.entries;
    loaded=true;
    render();
  }).catch(()=>{
    if(!controller.signal.aborted) content.textContent='Unable to load your tracker. Reload the page to try again.';
  });
  return () => controller.abort();
}
