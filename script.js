const processes = [];
let lastResults = [];

const form = document.getElementById('processForm');
const processIdInput = document.getElementById('processId');
const arrivalInput = document.getElementById('arrivalTime');
const burstInput = document.getElementById('burstTime');
const processTable = document.getElementById('processTable');
const resultTable = document.getElementById('resultTable');
const ganttChart = document.getElementById('ganttChart');

const palette = ['#6958d8','#4789e7','#20a779','#e79a47','#df6577','#3999a6','#8c63b5','#b18442'];

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const id = processIdInput.value.trim();
  const arrival = Number(arrivalInput.value);
  const burst = Number(burstInput.value);

  if (!id) return alert('Process ID tidak boleh kosong.');
  if (processes.some(p => p.id.toLowerCase() === id.toLowerCase())) {
    return alert('Process ID tersebut sudah digunakan.');
  }
  if (!Number.isInteger(arrival) || arrival < 0) return alert('Arrival Time harus berupa bilangan bulat >= 0.');
  if (!Number.isInteger(burst) || burst < 1) return alert('Burst Time harus berupa bilangan bulat >= 1.');

  processes.push({id, arrival, burst});
  form.reset();
  processIdInput.focus();
  invalidateResults();
  renderProcessTable();
});

document.getElementById('loadExample').addEventListener('click', () => {
  processes.splice(0, processes.length,
    {id:'P1',arrival:0,burst:7},
    {id:'P2',arrival:2,burst:4},
    {id:'P3',arrival:4,burst:1},
    {id:'P4',arrival:5,burst:4},
    {id:'P5',arrival:6,burst:2});
  invalidateResults();
  renderProcessTable();
});

document.getElementById('clearAll').addEventListener('click', () => {
  processes.length = 0;
  invalidateResults();
  renderProcessTable();
});

document.getElementById('runSimulation').addEventListener('click', runHRN);

function renderProcessTable() {
  if (!processes.length) {
    processTable.innerHTML = '<tr class="empty-row"><td colspan="4">No processes added yet. Add a process or load the example.</td></tr>';
    updateStats(0,0,0,0);
    return;
  }
  processTable.innerHTML = processes
    .slice().sort((a,b)=>a.arrival-b.arrival || a.id.localeCompare(b.id))
    .map(p => `<tr><td><span class="process-pill">${escapeHTML(p.id)}</span></td><td>${p.arrival}</td><td>${p.burst}</td><td><button class="delete-btn" data-id="${escapeHTML(p.id)}" aria-label="Remove ${escapeHTML(p.id)}">✕</button></td></tr>`)
    .join('');
  processTable.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const index = processes.findIndex(p => p.id === btn.dataset.id);
      if (index >= 0) processes.splice(index, 1);
      invalidateResults();
      renderProcessTable();
    });
  });
  document.getElementById('statProcesses').textContent = processes.length;
}

function invalidateResults() {
  lastResults = [];
  resultTable.innerHTML = '<tr class="empty-row"><td colspan="8">Run the simulation to view results.</td></tr>';
  ganttChart.innerHTML = 'Run the simulation to view the Gantt Chart.';
  const log = document.getElementById('decisionLogContent');
  if (log) log.innerHTML = 'Run the simulation to see each Response Ratio calculation.';
  updateStats(processes.length,0,0,0);
}

function runHRN() {
  if (!processes.length) return alert('Tambahkan minimal satu proses terlebih dahulu.');

  const pending = processes.map(p => ({...p, done:false}));
  const results = [];
  const segments = [];
  const decisions = [];
  let time = 0;

  while (pending.some(p => !p.done)) {
    const eligible = pending.filter(p => !p.done && p.arrival <= time);
    if (!eligible.length) {
      const nextArrival = Math.min(...pending.filter(p => !p.done).map(p => p.arrival));
      segments.push({id:'IDLE',start:time,finish:nextArrival,duration:nextArrival-time,idle:true});
      time = nextArrival;
      continue;
    }

    eligible.forEach(p => p.rr = ((time - p.arrival) + p.burst) / p.burst);
    const candidates = eligible.map(p => ({id:p.id,arrival:p.arrival,burst:p.burst,waiting:time-p.arrival,rr:p.rr}));
    eligible.sort((a,b) => b.rr-a.rr || a.arrival-b.arrival || a.id.localeCompare(b.id));
    const selected = eligible[0];
    decisions.push({time,candidates,chosen:selected.id});
    const start = time;
    const finish = time + selected.burst;
    const waiting = start - selected.arrival;
    const turnaround = finish - selected.arrival;
    const rr = (waiting + selected.burst) / selected.burst;

    selected.done = true;
    time = finish;
    const item = {id:selected.id,arrival:selected.arrival,burst:selected.burst,start,finish,waiting,turnaround,rr};
    results.push(item);
    segments.push({...item,duration:selected.burst});
  }

  lastResults = results;
  renderResults(results);
  renderGantt(segments);
  renderDecisionLog(decisions);
  const avgWaiting = results.reduce((sum,p)=>sum+p.waiting,0)/results.length;
  const avgTurnaround = results.reduce((sum,p)=>sum+p.turnaround,0)/results.length;
  updateStats(processes.length,avgWaiting,avgTurnaround,time);
}

function renderResults(results) {
  resultTable.innerHTML = results.map(p =>
    `<tr><td><span class="process-pill">${escapeHTML(p.id)}</span></td><td>${p.arrival}</td><td>${p.burst}</td><td>${p.start}</td><td>${p.finish}</td><td>${p.waiting}</td><td>${p.turnaround}</td><td>${p.rr.toFixed(2)}</td></tr>`
  ).join('');
}

function renderGantt(segments) {
  const totalDuration = segments.reduce((s,seg)=>s+seg.duration,0) || 1;
  const blocks = segments.map((seg,i) => {
    const color = seg.idle ? '#c4c9d5' : palette[processes.findIndex(p=>p.id===seg.id)%palette.length];
    return `<div class="gantt-block ${seg.idle?'idle':''}" style="--duration:${seg.duration};background:${color}" title="${escapeHTML(seg.id)}: ${seg.start} - ${seg.finish}">
      <span>${escapeHTML(seg.id)}</span><small>${seg.start} – ${seg.finish}</small></div>`;
  }).join('');
  const ticks = segments.map(seg => `<span style="--duration:${seg.duration}">${seg.start}</span>`).join('') + `<span style="flex:0 0 24px">${segments[segments.length-1].finish}</span>`;
  ganttChart.innerHTML = `<div class="gantt">${blocks}</div><div class="gantt-ticks">${ticks}</div>`;
}


function renderDecisionLog(decisions) {
  const container = document.getElementById('decisionLogContent');
  if (!container) return;
  container.innerHTML = decisions.map((step,index) => {
    const rows = step.candidates.map(p => {
      const selected = p.id === step.chosen;
      return `<tr class="${selected?'selected-row':''}"><td><span class="process-pill">${escapeHTML(p.id)}</span></td><td>${p.waiting}</td><td>${p.burst}</td><td class="calculation">(${p.waiting} + ${p.burst}) ÷ ${p.burst}</td><td><strong>${p.rr.toFixed(2)}</strong></td><td>${selected?'<span class="chosen">Selected</span>':'—'}</td></tr>`;
    }).join('');
    return `<article class="decision-step"><div class="decision-header"><strong>Decision ${index+1} · CPU Time ${step.time}</strong><span class="chosen">Selected: ${escapeHTML(step.chosen)}</span></div><div class="decision-table"><table><thead><tr><th>Process</th><th>Waiting Time</th><th>Burst Time</th><th>RR Calculation</th><th>Response Ratio</th><th>Decision</th></tr></thead><tbody>${rows}</tbody></table></div></article>`;
  }).join('');
}

function updateStats(count,waiting,turnaround,finish) {
  document.getElementById('statProcesses').textContent = count;
  document.getElementById('statWaiting').innerHTML = `${waiting.toFixed(2)}<span class="unit"> time</span>`;
  document.getElementById('statTurnaround').innerHTML = `${turnaround.toFixed(2)}<span class="unit"> time</span>`;
  document.getElementById('statFinish').innerHTML = `${finish}<span class="unit"> time</span>`;
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}

renderProcessTable();
