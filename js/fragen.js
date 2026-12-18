/*
 * Fragenübersicht zum Durchsehen und Ausdrucken.
 * Liest dieselben JSON-Dateien wie das Pult und zeigt sie in Spielreihenfolge.
 */
import { SETS, RESERVE_FILE } from './sets.js';
import { MULTIPLIERS, multiplierLabel, prepareQuestion } from './game.js';
import { VERSION } from './version.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

async function fetchJson(file) {
  const res = await fetch(file, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  return res.json();
}

const sum = (q) => q.answers.reduce((a, b) => a + b.points, 0);

function answersTable(q) {
  const rows = q.answers.map((a, i) => `
    <tr>
      <td class="rank">${i + 1}</td>
      <td class="txt">${esc(a.text)}</td>
      <td class="pts">${a.points}</td>
      <td class="alt">${a.alt.length ? esc(a.alt.join(', ')) : '<span class="none">–</span>'}</td>
    </tr>`).join('');
  return `
    <table class="answers">
      <thead><tr><th>#</th><th>Antwort</th><th class="pts">Pkt.</th><th class="alt">zählt auch</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function questionCard(raw, label, extra = '') {
  const q = prepareQuestion(raw);
  const hint = q.hint ? `<p class="hint"><b>Spickzettel:</b> ${esc(q.hint)}</p>` : '';
  return `
    <article class="q">
      <div class="q-meta"><span class="label">${label}</span>${extra}<span class="id">${esc(q.id)}</span></div>
      <h3>${esc(q.question)}</h3>
      ${hint}
      ${answersTable(q)}
      <p class="q-sum">${q.answers.length} Antworten · Summe ${sum(q)} von 100</p>
    </article>`;
}

function setSection(set) {
  const n = Math.min(set.rounds.length, MULTIPLIERS.length);
  const mults = MULTIPLIERS.slice(MULTIPLIERS.length - n);
  const rounds = set.rounds.slice(0, n)
    .map((q, i) => questionCard(q, `Runde ${i + 1}`, `<span class="mult m${mults[i]}">${multiplierLabel(mults[i])}</span>`))
    .join('');
  const finale = (set.finale || []).slice(0, 5);
  const tops = finale.reduce((a, q) => a + Math.max(...q.answers.map((x) => x.points)), 0);
  const finaleHtml = finale.length ? `
    <h3 class="part">Finale <small>alle Top-Antworten zusammen: ${tops} Punkte (Ziel: 200 mit beiden Spielern)</small></h3>
    ${finale.map((q, i) => questionCard(q, `Finalfrage ${i + 1}`)).join('')}` : '';
  return `
    <section class="set" id="${esc(set.id)}">
      <h2>${esc(set.title)}</h2>
      <h3 class="part">Hauptrunden</h3>
      ${rounds}
      ${finaleHtml}
    </section>`;
}

function reserveSection(reserve, sets) {
  const list = reserve.questions;
  const order = (fromEnd, i) => (fromEnd ? list.length - i : i + 1);
  const cards = list.map((q, i) => {
    const badges = sets.map((s) => `<span class="order">${esc(s.title)}: ${order(!!s.reserveFromEnd, i)}.</span>`).join('');
    return questionCard(q, `Reserve ${i + 1}`, badges);
  }).join('');
  const how = sets.map((s) => `${esc(s.title)} nimmt sie ${s.reserveFromEnd ? 'von hinten' : 'von vorn'}`).join(', ');
  return `
    <section class="set" id="reserve">
      <h2>${esc(reserve.title)} <small>${list.length} Fragen</small></h2>
      <p class="note">Für „Frage tauschen“ und das Stechen. Die nächste freie Reservefrage kommt automatisch: ${how}. Die Zahl hinter dem Spiel zeigt, als wievielte die Frage drankommt.</p>
      ${cards}
    </section>`;
}

async function main() {
  try {
    const sets = [];
    for (const s of SETS) sets.push(await fetchJson(s.file));
    const reserve = await fetchJson(RESERVE_FILE);
    $('content').innerHTML = sets.map(setSection).join('') + reserveSection(reserve, sets);
    $('toc').innerHTML = [...sets, reserve]
      .map((s) => `<a href="#${esc(s.id)}">${esc(s.title)}</a>`).join('');
    const count = sets.reduce((a, s) => a + s.rounds.length + (s.finale || []).length, 0) + reserve.questions.length;
    $('foot').textContent = `${count} Fragen · Stand ${new Date().toLocaleDateString('de-DE')} · Version ${VERSION}`;
  } catch (e) {
    $('content').innerHTML = `<p class="error">Die Fragen konnten nicht geladen werden (${esc(e.message)}).</p>`;
  }
}

function toggle(id, cls) {
  const box = $(id);
  const set = () => document.body.classList.toggle(cls, !box.checked);
  box.addEventListener('change', set);
  set();
}

toggle('showAlt', 'no-alt');
toggle('showHint', 'no-hint');
$('printBtn').addEventListener('click', () => window.print());
main();
