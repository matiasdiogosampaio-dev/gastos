import { CATS, lerValor, dataLocal, mudarMes, despesaValida, orcamentoValido, resumo, historico, juntarCopia,
  recorrenteValida, proximaData, lancarRecorrentes, previsao, procurar, acumuladoPorDia } from './logic.js';

const $ = id => document.getElementById(id);
const CHAVE = 'gastos-despesas';
const CHAVE_REC = 'gastos-recorrentes';
const CHAVE_ORC = 'gastos-orcamento';
const euros = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const eur = cent => euros.format(cent / 100);
const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const hoje = () => dataLocal(new Date());
const comoData = s => new Date(s + 'T12:00');
const nomeDoMes = (m, opcoes = { month: 'long', year: 'numeric' }) => comoData(m + '-01').toLocaleDateString('pt-PT', opcoes);

let despesas = ler(CHAVE, despesaValida);
let recorrentes = ler(CHAVE_REC, recorrenteValida);
let mesAtual = hoje().slice(0, 7);
let mes = mesAtual;
let ecra = 'inicio';
let escolhida = null;   // categoria destacada na roda
let aEditar = null;     // despesa aberta no formulário, ou null se for nova
let recAEditar = null;  // o mesmo, para uma despesa recorrente
let pesquisa = '';
let hojeVisto = hoje();
let mesNoGrafico = mesAtual;
let diaNoGrafico = null; // dia escolhido no gráfico diário; null escolhe por defeito
let orcamento = lerOrcamento(); // em cêntimos, ou null
let relogioAviso;
const semMovimento = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- guardar e ler ---------- */
function ler(chave, valida) {
  const texto = localStorage.getItem(chave);
  if (!texto) return [];
  try {
    const lista = JSON.parse(texto);
    if (Array.isArray(lista) && lista.every(valida)) return lista;
    throw new Error('dados inválidos');
  } catch {
    // Guarda o original à parte, para a próxima gravação não o destruir.
    localStorage.setItem(`${chave}-danificado-${Date.now()}`, texto);
    setTimeout(() => avisar('Alguns dados estavam danificados. Importa a tua cópia de segurança.'));
    try { return JSON.parse(texto).filter(valida); } catch { return []; }
  }
}

function lerOrcamento() {
  const v = Number(localStorage.getItem(CHAVE_ORC));
  return orcamentoValido(v) ? v : null;
}

function guardarOrcamento(v) {
  try { v ? localStorage.setItem(CHAVE_ORC, v) : localStorage.removeItem(CHAVE_ORC); }
  catch { avisar('Não foi possível guardar o orçamento.'); return; }
  orcamento = v;
}

// Lança as recorrentes em atraso e só muda o ecrã depois de os dados estarem mesmo guardados.
// Devolve as despesas lançadas, ou null se não conseguiu guardar.
function guardar(novasDespesas, novasRecorrentes = recorrentes) {
  const r = lancarRecorrentes(novasDespesas, novasRecorrentes, hoje());
  try {
    localStorage.setItem(CHAVE, JSON.stringify(r.despesas));
    localStorage.setItem(CHAVE_REC, JSON.stringify(r.recorrentes));
  } catch {
    try { localStorage.setItem(CHAVE, JSON.stringify(despesas)); } catch {}
    avisar('Não foi possível guardar. O armazenamento pode estar cheio.');
    return null;
  }
  ({ despesas, recorrentes } = r);
  navigator.storage?.persist?.();
  desenhar();
  return r.novas;
}

function lancarEmAtraso() {
  if (!lancarRecorrentes(despesas, recorrentes, hoje()).novas.length) return;
  const novas = guardar(despesas);
  if (novas) avisar(`Lançado automaticamente: ${[...new Set(novas.map(nomeDe))].slice(0, 3).join(', ')}${novas.length > 3 ? '…' : ''}`);
}

/* ---------- ecrãs ---------- */
const nomeDe = d => d.desc || CATS.find(c => c.id === d.cat).nome;
const diaCurto = data => comoData(data).toLocaleDateString('pt-PT',
  { day: 'numeric', month: 'short', ...(data.slice(0, 4) !== mesAtual.slice(0, 4) && { year: 'numeric' }) });

const linha = (d, comCategoria = true) => {
  const i = CATS.findIndex(c => c.id === d.cat);
  const dia = d.data ? diaCurto(d.data) : `próxima a ${diaCurto(proximaData(d))}`;
  return `<li><button class="linha" data-${d.data ? 'editar' : 'recorrente'}="${esc(d.id)}">
    ${icone(i)}
    <span class="t"><span>${esc(nomeDe(d))}</span><small>${d.desc && comCategoria ? CATS[i].nome + ' · ' : ''}${dia}</small></span>
    <b>${eur(d.cent)}</b></button></li>`;
};

// Pela ordem de CATS em logic.js.
const DESENHOS = [
  '<path d="M7 3v18M4 3v5q0 3 3 3t3-3V3M17 21V3q-4 2-4 10h4"/>',
  '<rect x="5" y="4" width="14" height="14" rx="3"/><path d="M5 11h14M8 18v2M16 18v2M8.5 14.5h.01M15.5 14.5h.01"/>',
  '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
  '<path d="M7 7h10q4 0 4 7t-5 1H8q-5 6-5-1t4-7zM8 10v3M6.500 11.500h3M16 11.500h.01"/>',
  '<path d="M12 20Q3 14 3 8.500 3.500 4 7.500 4 10.500 4 12 7q1.500-3 4.500-3 4 0 4.500 4.500Q21 14 12 20z"/>',
  '<path d="M5 8h14l1 12H4zM9 8V7a3 3 0 0 1 6 0v1"/>',
  '<path d="m12 5 10 5-10 5L2 10zM6 12v5q6 4 12 0v-5"/>',
  '<path stroke-width="3.5" d="M6 12h.01M12 12h.01M18 12h.01"/>',
];
const icone = i => `<span class="ic" style="--c:var(--c${i + 1})" aria-hidden="true"><svg class="i" viewBox="0 0 24 24">${DESENHOS[i]}</svg></span>`;

const semGastos = '<div class="vazio"><strong>Sem gastos neste mês</strong>Toca em + para registar uma despesa.</div>';

function estadoOrcamento(total) {
  if (!orcamento) return '';
  return `<p${total > orcamento ? ' class="acima"' : ''}>${Math.round(total / orcamento * 100)}% do orçamento de ${eur(orcamento)}</p>`;
}

// Uma fatia por categoria; com orçamento, o espaço vazio é o que ainda resta.
function barraCategorias(total, grupos) {
  if (!orcamento && !total) return '';
  const fatias = [...grupos].sort((a, b) => b.cent - a.cent).map((g, i) => `<i style="--c:var(--c${g.cor});--v:${g.cent};--n:${i}"></i>`);
  if (orcamento > total) fatias.push(`<i style="--c:transparent;--v:${orcamento - total}"></i>`);
  return `<div class="barra-cats" aria-hidden="true">${fatias.join('')}</div>`;
}

function cartoes(total) {
  const p = mes === mesAtual ? previsao(despesas, recorrentes, hoje()) : null;
  const cartao = (nome, cent) => `<div><small>${nome}</small><strong>${eur(cent)}</strong></div>`;
  const lista = (orcamento ? cartao(total > orcamento ? 'Acima do limite' : 'Restam', Math.abs(orcamento - total)) : '')
    + (p === null ? '' : cartao('Previsão do mês', p));
  return lista && `<div class="dupla">${lista}</div>`;
}

// Resultados da pesquisa em todos os meses ou, sem pesquisa, os gastos do mês por categoria.
function conteudoLista() {
  if (pesquisa.trim()) {
    const rs = procurar(despesas, pesquisa);
    return `<p class="nota" role="status">${rs.length === 1 ? '1 resultado' : `${rs.length} resultados`} em todos os meses · ${eur(rs.reduce((s, d) => s + d.cent, 0))}</p>` +
      (rs.length ? `<ul class="card">${rs.map(d => linha(d)).join('')}</ul>` : '');
  }
  const { grupos } = resumo(despesas, mes);
  if (!grupos.length) return semGastos;
  return [...grupos].sort((a, b) => b.cent - a.cent).map(g =>
    `<section class="card" style="--c:var(--c${g.cor})"><div class="cab">${icone(g.cor - 1)}<span>${g.nome}</span><b>${eur(g.cent)}</b></div>
    <ul>${g.itens.map(d => linha(d, false)).join('')}</ul></section>`).join('') + '<p class="nota">Toca numa despesa para a editar ou apagar.</p>';
}

function seccaoMeses() {
  const { meses, passados, media } = historico(despesas, mesAtual);
  const maximo = Math.max(orcamento ?? 0, ...meses.map(m => m.cent)) || 1;
  const colunas = meses.map(({ mes: m, cent }, i) => {
    const cor = !orcamento ? '' : cent > orcamento ? 'mau' : 'bom';
    const ano = i === 0 || m.endsWith('-01') ? ` <small>${m.slice(0, 4)}</small>` : '';
    return `<button class="col ${cor}" data-barra="${m}" aria-label="${nomeDoMes(m)}: ${eur(cent)}" style="--h:${cent / maximo};--n:${Math.min(i, 12)}">
      <b>${Math.round(cent / 100)} €</b><i></i><span>${nomeDoMes(m, { month: 'short' }).replace('.', '')}${ano}</span></button>`;
  }).join('');
  const atual = meses.find(m => m.mes === mesAtual).cent;
  return `<h2>Todos os meses</h2>
    <div class="card meses">
      <div class="numeros"><div><small>Média mensal</small><strong>${media === null ? '–' : eur(media)}</strong></div>
        <button data-orcamento><small>Orçamento</small><strong>${orcamento ? eur(orcamento) : 'Definir'}</strong></button></div>
      <div class="grafico"><div class="colunas"${orcamento ? ` style="--orc:${orcamento / maximo}"` : ''}>${colunas}</div></div>
      ${orcamento ? '<p class="chave"><span class="bom">Dentro</span><span class="mau">Acima</span><span class="traco">Orçamento</span></p>' : ''}
      <p id="detalhe" role="status"></p>
    </div>
    <h2 id="tituloDiario"></h2>
    <div class="card diario"><p id="detalheDia"></p><div id="dias" role="slider" tabindex="0" aria-label="Dia do mês" aria-valuemin="1"></div></div>
    ${passados.length ? `<h2>Comparados com ${nomeDoMes(mesAtual, { month: 'long' })}, até agora</h2><ul class="card">${[...passados].reverse().map(m =>
      `<li><button class="linha" data-ver="${m.mes}"><span class="t"><span class="maiuscula">${nomeDoMes(m.mes)}</span><small>${comparar(m.cent, atual)}</small></span><b>${eur(m.cent)}</b></button></li>`).join('')}</ul>`
      : '<p class="nota">A média e a comparação aparecem quando tiveres gastos de meses anteriores.</p>'}`;
}

function comparar(cent, atual) {
  const dif = cent - atual;
  return dif === 0 ? 'Igual' : `${eur(Math.abs(dif))} ${dif > 0 ? 'a mais' : 'a menos'}`;
}

const ecras = {
  inicio({ total, doMes, grupos }) {
    // A lista está por ordem de registo; a ordenação é estável, por isso as mais recentes ficam primeiro.
    const ultimas = [...doMes].reverse().sort((a, b) => b.data.localeCompare(a.data)).slice(0, 3);
    const topo = `<div id="total">${mes === mesAtual ? `<p class="maiuscula">${comoData(hoje()).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</p>` : ''}<p>${mes === mesAtual ? 'Gasto este mês' : 'Total do mês'}</p><strong id="valorTotal">${eur(total)}</strong>${barraCategorias(total, grupos)}${estadoOrcamento(total)}</div>
      ${cartoes(total)}
      ${ultimas.length ? `<h2>Últimas despesas</h2><ul class="card">${ultimas.map(d => linha(d)).join('')}</ul>` : ''}
    `;
    if (!despesas.length) return topo + '<div class="vazio"><strong>Ainda sem gastos</strong>Toca em + para registar o primeiro: basta o valor e a categoria.</div>';
    return `<div class="capa">${topo}<button id="descer" data-descer>Ver todos os meses<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div>
      <div id="elevador"><section>${seccaoMeses()}</section></div>`;
  },
  lista() {
    if (!despesas.length) return semGastos;
    return `<input type="search" id="pesquisa" value="${esc(pesquisa)}" placeholder="Procurar em todos os meses" aria-label="Procurar despesas" enterkeyhint="search" autocomplete="off">
      <div id="resultados">${conteudoLista()}</div>`;
  },
  roda({ total, grupos }) {
    if (!grupos.length) return semGastos;
    let soma = 0;
    const ponto = (f, r) => [Math.sin(f * 2 * Math.PI) * r, -Math.cos(f * 2 * Math.PI) * r].map(n => n.toFixed(3)).join(' ');
    const fatias = grupos.map(g => {
      const a = soma / total, b = (soma += g.cent) / total;
      const attr = `class="f" data-cat="${g.id}" pathLength="1" style="stroke:var(--c${g.cor})"`;
      const folga = Math.min(.003, (b - a) / 4); // espaço entre fatias, sem fazer desaparecer as mais finas
      return grupos.length === 1 ? `<circle r="88" transform="rotate(-90)" ${attr}/>`
        : `<path d="M${ponto(a + folga, 88)}A88 88 0 ${b - a > .5 ? 1 : 0} 1 ${ponto(b - folga, 88)}" ${attr}/>`;
    }).join('');
    return `<div id="roda"><svg id="bolo" viewBox="-100 -100 200 200" role="img" aria-label="Gastos do mês por categoria; valores na lista abaixo">${fatias}</svg>
      <div id="centro"></div></div>
      <ul class="card">${[...grupos].sort((a, b) => b.cent - a.cent).map((g, i) =>
        `<li style="--n:${i + 1}"><button class="linha" data-cat="${g.id}" style="--c:var(--c${g.cor})">
        ${icone(g.cor - 1)}<span class="t">${g.nome}<span class="prop"><i style="--v:${g.cent / total}"></i></span></span><span class="valorPct"><b>${eur(g.cent)}</b><small>${g.pct || '<1'}%</small></span></button></li>`).join('')}</ul>`;
  },
  ajustes: () => '', // o conteúdo está fixo em index.html
};

// Destaca a categoria escolhida sem redesenhar, para as transições não recomeçarem.
function destacar() {
  if (!$('centro')) return;
  const { total, grupos } = resumo(despesas, mes);
  const g = grupos.find(x => x.id === escolhida);
  $('centro').innerHTML = `<span>${g ? g.nome : 'Total'}</span><strong>${eur(g ? g.cent : total)}</strong><small>${g ? (g.pct || '<1') + '%' : ''}</small>`;
  contar($('centro').querySelector('strong'), g ? g.cent : total);
  $('ecra').querySelectorAll('[data-cat]').forEach(el => {
    el.classList.toggle('apagada', !!g && el.dataset.cat !== g.id);
    el.classList.toggle('ativa', el.dataset.cat === g?.id);
    if (el.matches('button')) el.setAttribute('aria-pressed', el.dataset.cat === g?.id);
  });
}

// Os algarismos saltam para o ecrã um a um, da esquerda para a direita, enquanto o valor cresce de 0.
const DURACAO = 500;
function contar(el, ate) {
  const final = eur(ate), virgula = final.indexOf(',');
  const parado = `${final.slice(0, virgula)}<span class="cent">${final.slice(virgula)}</span>`;
  el.setAttribute('role', 'img'); // para o VoiceOver ler o valor inteiro de uma vez
  el.setAttribute('aria-label', final);
  if (semMovimento.matches) { el.innerHTML = parado; return; }
  const nAlgarismos = final.replace(/\D/g, '').length;
  el.innerHTML = [...final].map((c, i) => `<span class="salta${i >= virgula ? ' cent' : ''}" style="--i:${i / (final.length - 1)}">${c}</span>`).join('');
  const algarismos = [...el.children].filter(s => /\d/.test(s.textContent));
  const inicio = performance.now();
  const passo = agora => {
    if (!el.isConnected) return;
    const t = Math.min(1, Math.max(0, agora - inicio) / DURACAO);
    if (t === 1) { el.innerHTML = parado; return; }
    const valor = String(Math.round(ate * (1 - (1 - t) ** 3))).padStart(nAlgarismos, '0');
    algarismos.forEach((s, i) => { s.textContent = valor[i]; });
    requestAnimationFrame(passo);
  };
  passo(inicio);
}

// Os meses sobem quando se faz scroll até eles e voltam a esconder-se ao regressar ao topo.
const aoVer = new IntersectionObserver(es => es.forEach(e =>
  e.target.classList.toggle('visto', e.isIntersecting)), { rootMargin: '0px 0px -130px' });

function detalharMes() {
  const { meses } = historico(despesas, mesAtual);
  if (!meses.some(x => x.mes === mesNoGrafico)) mesNoGrafico = mesAtual;
  const m = meses.find(x => x.mes === mesNoGrafico);
  const atual = meses.find(x => x.mes === mesAtual).cent;
  $('ecra').querySelectorAll('.col').forEach(el => el.setAttribute('aria-pressed', el.dataset.barra === m.mes));
  $('detalhe').innerHTML = `<strong class="maiuscula">${nomeDoMes(m.mes)}: ${eur(m.cent)}</strong><small>${m.mes === mesAtual ? 'Mês em curso, ainda não conta para a média' : `${comparar(m.cent, atual)} ${m.cent === atual ? 'a' : 'do que'} ${nomeDoMes(mesAtual, { month: 'long' })}`}</small>`;
  desenharDias();
}

// Linha do gasto acumulado no mês escolhido no gráfico de cima.
// No mês atual, para em hoje, ou na última despesa se houver alguma com data futura.
let acumulado = [];
function desenharDias() {
  const dias = acumuladoPorDia(despesas, mesNoGrafico), n = dias.length, total = dias.at(-1);
  const diaHoje = Number(hoje().slice(8));
  const ultimo = mesNoGrafico === mesAtual ? Math.max(diaHoje, total ? dias.indexOf(total) + 1 : 0) : n;
  acumulado = dias.slice(0, ultimo);
  const pontos = acumulado.map((cent, i) => `${i + .5} ${total ? 100 - cent / total * 100 : 100}`);
  $('tituloDiario').innerHTML = `<span class="maiuscula">${nomeDoMes(mesNoGrafico, { month: 'long' })}, acumulado</span>`;
  $('dias').setAttribute('aria-valuemax', ultimo);
  $('dias').innerHTML = `<small>${total ? eur(total) : ''}</small>
    <div class="area"><svg viewBox="0 0 ${n} 100" preserveAspectRatio="none" aria-hidden="true">
      <path class="fundo" d="M.5 100L${pontos.join('L')}L${ultimo - .5} 100Z"/><path class="linhaAc" d="M${pontos.join('L')}"/>
      <path class="pontos" d="${pontos.map(p => `M${p}h0`).join('')}"/></svg><div id="cursor"></div></div>
    <div class="eixo">${dias.map((_, i) => `<span>${i % 7 === 0 ? i + 1 : ''}</span>`).join('')}</div>`;
  escolherDia(diaNoGrafico ?? (mesNoGrafico === mesAtual ? diaHoje : n));
}

function escolherDia(dia) {
  dia = Math.min(acumulado.length, Math.max(1, dia));
  const data = `${mesNoGrafico}-${String(dia).padStart(2, '0')}`;
  const doDia = despesas.filter(d => d.data === data);
  const nomeDia = comoData(data).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' });
  const valor = eur(acumulado[dia - 1]);
  const total = acumulado.at(-1);
  const n = $('dias').querySelector('.eixo').children.length;
  $('cursor').style.cssText = `left:${(dia - .5) / n * 100}%;--y:${total ? acumulado[dia - 1] / total : 0}`;
  $('dias').setAttribute('aria-valuenow', dia);
  $('dias').setAttribute('aria-valuetext', `Até ${nomeDia}: ${valor}`);
  $('detalheDia').innerHTML = `<strong>Até ${data === hoje() ? 'hoje, ' : ''}${nomeDia}: ${valor}</strong><small>${doDia.length ? `+${eur(doDia.reduce((s, d) => s + d.cent, 0))} neste dia: ${esc(doDia.map(nomeDe).join(', '))}` : 'Sem gastos neste dia'}</small>`;
}

// lado: -1 ou 1 faz o conteúdo entrar da esquerda ou da direita, 0 só de baixo; sem valor, não anima.
function desenhar(lado = null) {
  const { meses } = historico(despesas, mesAtual);
  const emAjustes = ecra === 'ajustes';
  $('nomeMes').textContent = emAjustes ? 'Ajustes' : nomeDoMes(mes);
  $('antes').hidden = $('depois').hidden = emAjustes;
  $('antes').disabled = mes <= meses[0].mes;
  $('depois').disabled = mes >= meses.at(-1).mes;
  $('voltar').hidden = emAjustes || mes === mesAtual;
  const r = resumo(despesas, mes);
  $('ecra').classList.remove('entra');
  $('ecra').innerHTML = ecras[ecra](r);
  destacar();
  if (lado !== null) {
    $('ecra').style.setProperty('--lado', lado);
    void $('ecra').offsetWidth; // obriga o browser a recomeçar a animação
    $('ecra').classList.add('entra');
  }
  if (ecra === 'inicio') contar($('valorTotal'), r.total);
  const grafico = $('ecra').querySelector('.grafico');
  if (grafico) {
    detalharMes();
    grafico.scrollLeft = grafico.scrollWidth;
    aoVer.disconnect();
    aoVer.observe($('elevador'));
  }
  $('ajustes').hidden = !emAjustes;
  $('recorrentes').innerHTML = recorrentes.map(r => linha(r, false)).join('');
  document.querySelector('nav').style.setProperty('--p', Object.keys(ecras).indexOf(ecra));
  document.querySelectorAll('nav button').forEach(b =>
    b.dataset.ecra === ecra ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
}

function avisar(texto, anular) {
  clearTimeout(relogioAviso);
  $('msg').textContent = texto;
  $('anular').hidden = !anular;
  $('anular').onclick = () => { $('aviso').hidden = true; anular(); };
  $('aviso').hidden = false;
  relogioAviso = setTimeout(() => { $('aviso').hidden = true; }, 6000);
}

/* ---------- formulário ---------- */
$('cats').insertAdjacentHTML('beforeend', CATS.map((c, i) =>
  `<label style="--c:var(--c${i + 1})"><input type="radio" name="cat" value="${c.id}">${icone(i)}${c.nome}</label>`).join(''));

// d: despesa a editar; r: recorrente a editar; repetir: abrir já com a repetição ligada.
function abrir({ d = null, r = null, repetir = false } = {}) {
  aEditar = d;
  recAEditar = r;
  const x = d ?? r;
  $('form').reset();
  $('erro').textContent = '';
  $('titulo').textContent = r ? 'Editar recorrente' : d ? 'Editar despesa' : 'Nova despesa';
  $('apagar').hidden = !x;
  $('apagar').textContent = r ? 'Deixar de repetir' : 'Apagar despesa';
  // Uma despesa que já pertence a uma recorrente não pode criar outra.
  $('linhaRepetir').hidden = !!r || !!d && (d.id.startsWith('rec-') || recorrentes.some(y => y.id === d.id));
  $('repetir').checked = repetir;
  $('data').value = d?.data ?? (r ? proximaData(r) : mes === mesAtual || repetir ? hoje() : mes + '-01');
  if (x) {
    $('valor').value = (x.cent / 100).toFixed(2).replace('.', ',');
    $('desc').value = x.desc;
    $('form').elements.cat.value = x.cat;
  }
  legendaData();
  $('dlg').showModal();
  $('dlg').scrollTop = 0;
  if (!x) $('valor').focus();
}
function legendaData() {
  $('nomeData').textContent = recAEditar ? 'Próxima vez' : $('repetir').checked && !aEditar ? 'Primeira vez' : 'Data';
}
$('repetir').onchange = legendaData;

$('form').addEventListener('submit', e => {
  e.preventDefault();
  const nova = {
    id: (aEditar ?? recAEditar)?.id ?? crypto.randomUUID(),
    cent: lerValor($('valor').value),
    cat: $('form').elements.cat.value,
    desc: $('desc').value.trim(),
    data: $('data').value,
  };
  const erro = !nova.cent ? 'Escreve um valor válido, por exemplo 25 ou 12,50.'
    : !nova.cat ? 'Escolhe uma categoria.'
    : !despesaValida(nova) ? 'Escolhe uma data válida.' : '';
  $('erro').textContent = erro;
  if (erro) return;
  if (recAEditar || $('repetir').checked) return guardarRecorrente(nova);
  const mesAntes = mes;
  if (nova.data.slice(0, 7) !== mes) mudarPara(nova.data.slice(0, 7));
  if (guardar(trocar(despesas, nova))) {
    $('dlg').close();
    if (ecra === 'ajustes') avisar('Despesa guardada'); // aqui a despesa nova não se vê
  }
  else mudarPara(mesAntes);
});

const trocar = (lista, x) => lista.some(y => y.id === x.id) ? lista.map(y => y.id === x.id ? x : y) : [...lista, x];

function guardarRecorrente({ data, ...resto }) {
  const antes = [despesas, recorrentes];
  const mesData = data.slice(0, 7);
  // Sem mexer na data, mantém o dia original: dia 31 não passa a 28 por se editar em fevereiro.
  const quando = recAEditar && data === proximaData(recAEditar)
    ? { dia: recAEditar.dia, ate: recAEditar.ate }
    : { dia: Number(data.slice(8)), ate: aEditar ? mesData : mudarMes(mesData, -1) };
  const rec = { ...resto, ...quando };
  const novas = guardar(aEditar ? trocar(despesas, { ...resto, data }) : despesas, trocar(recorrentes, rec));
  if (!novas) return;
  $('dlg').close();
  avisar(novas.length > 1 ? `Lançadas ${novas.length} despesas, desde ${diaCurto(novas[0].data)}` : `Repete todos os meses. Próxima: ${diaCurto(proximaData(recorrentes.find(r => r.id === rec.id)))}`,
    () => guardar(...antes));
}

$('cancelar').onclick = () => $('dlg').close();
$('apagar').onclick = () => {
  const d = aEditar, r = recAEditar;
  if (!(r ? guardar(despesas, recorrentes.filter(x => x.id !== r.id)) : guardar(despesas.filter(x => x.id !== d.id)))) return;
  $('dlg').close();
  if (r) avisar('Deixou de repetir. As despesas já lançadas ficam.', () => guardar(despesas, [...recorrentes, r]));
  else avisar('Despesa apagada', () => guardar([...despesas, d]));
};

/* ---------- navegação ---------- */
function abrirEcra(novo) {
  const ordem = Object.keys(ecras);
  const lado = Math.sign(ordem.indexOf(novo) - ordem.indexOf(ecra));
  ecra = novo;
  escolhida = null;
  pesquisa = '';
  desenhar(lado);
  scrollTo(0, 0);
}
document.querySelector('nav').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'nova') abrir();
  else if (b.dataset.ecra === ecra) scrollTo({ top: 0, behavior: 'smooth' });
  else abrirEcra(b.dataset.ecra);
});
$('ecra').addEventListener('click', e => {
  const alvo = e.target.closest('[data-editar],[data-cat],[data-barra],[data-ver],[data-orcamento],[data-descer]');
  if (!alvo) return;
  if (alvo.dataset.barra) { mesNoGrafico = alvo.dataset.barra; diaNoGrafico = null; detalharMes(); }
  else if (alvo.dataset.ver) { mudarPara(alvo.dataset.ver); abrirEcra('lista'); }
  else if ('orcamento' in alvo.dataset) { abrirEcra('ajustes'); $('orcamento').focus(); }
  else if ('descer' in alvo.dataset) scrollTo({ top: $('elevador').offsetTop - 20, behavior: semMovimento.matches ? 'auto' : 'smooth' });
  else if (alvo.dataset.editar) abrir({ d: despesas.find(d => d.id === alvo.dataset.editar) });
  else if (alvo.dataset.cat) {
    escolhida = escolhida === alvo.dataset.cat ? null : alvo.dataset.cat;
    destacar();
  }
});
$('ecra').addEventListener('input', e => {
  if (e.target.id !== 'pesquisa') return;
  pesquisa = e.target.value;
  $('resultados').innerHTML = conteudoLista();
});
// Tocar ou arrastar o dedo sobre o gráfico diário escolhe o dia.
const apontarDia = e => {
  const alvo = e.target.closest('#dias');
  if (!alvo || (e.type === 'pointermove' && !e.buttons)) return;
  const { left, width } = alvo.getBoundingClientRect();
  const n = alvo.querySelector('.eixo').children.length;
  diaNoGrafico = Math.min(acumulado.length, Math.max(1, Math.ceil((e.clientX - left) / width * n)));
  escolherDia(diaNoGrafico);
};
$('ecra').addEventListener('pointerdown', apontarDia);
$('ecra').addEventListener('pointermove', apontarDia);
$('ecra').addEventListener('keydown', e => {
  const passo = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
  if (e.target.id !== 'dias' || !passo) return;
  e.preventDefault();
  escolherDia(Number(e.target.getAttribute('aria-valuenow')) + passo);
  diaNoGrafico = Number(e.target.getAttribute('aria-valuenow'));
});
$('recorrentes').addEventListener('click', e => {
  const b = e.target.closest('[data-recorrente]');
  if (b) abrir({ r: recorrentes.find(r => r.id === b.dataset.recorrente) });
});
$('novaRecorrente').onclick = () => abrir({ repetir: true });

/* ---------- deslizar entre abas ---------- */
{
  const area = document.querySelector('main'), nav = document.querySelector('nav');
  const folhas = [$('ecra'), $('ajustes')];
  let gesto = null;
  const mover = (px, transicao) => {
    folhas.forEach(f => { f.style.transition = transicao; f.style.transform = px ? `translateX(${px}px)` : ''; });
    nav.classList.toggle('arrasta', !!px);
    nav.style.setProperty('--p', Object.keys(ecras).indexOf(ecra) - px / innerWidth);
  };
  // Nos gráficos, o gesto horizontal é para percorrer os meses ou os dias.
  area.addEventListener('touchstart', e => {
    if (gesto?.horizontal) mover(0, 'none');
    const t = e.touches[0];
    gesto = e.touches.length === 1 && !e.target.closest('.grafico,#dias,input') ? { x: t.clientX, y: t.clientY, quando: e.timeStamp, dx: 0, horizontal: false } : null;
  }, { passive: true });
  area.addEventListener('touchmove', e => {
    if (!gesto) return;
    const dx = e.touches[0].clientX - gesto.x, dy = e.touches[0].clientY - gesto.y;
    if (!gesto.horizontal) {
      if (Math.hypot(dx, dy) < 8) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.2) { gesto = null; return; }
      gesto.horizontal = true;
    }
    if (e.cancelable) e.preventDefault(); // impede o scroll vertical durante o gesto
    const ordem = Object.keys(ecras);
    gesto.dx = dx;
    gesto.destino = ordem[ordem.indexOf(ecra) - Math.sign(dx)];
    mover(gesto.destino ? dx : dx * .2, 'none');
  }, { passive: false });
  const largar = e => {
    if (!gesto?.horizontal) { gesto = null; return; }
    const { dx, destino, quando } = gesto;
    gesto = null;
    const passou = e.type === 'touchend' && destino && (Math.abs(dx) > innerWidth * .25 || Math.abs(dx) / (e.timeStamp - quando) > .4);
    mover(0, passou ? 'none' : 'transform .35s var(--ease)');
    if (passou) abrirEcra(destino);
  };
  area.addEventListener('touchend', largar);
  area.addEventListener('touchcancel', largar);
}

function mudarPara(m) { mes = mesNoGrafico = m; diaNoGrafico = null; }
const irPara = delta => { mudarPara(mudarMes(mes, delta)); pesquisa = ''; escolhida = null; desenhar(delta); };
$('antes').onclick = () => irPara(-1);
$('depois').onclick = () => irPara(1);
$('voltar').onclick = () => { const lado = mes < mesAtual ? 1 : -1; mudarPara(mesAtual); escolhida = null; desenhar(lado); };

/* ---------- orçamento ---------- */
const textoOrcamento = () => orcamento ? (orcamento / 100).toFixed(2).replace('.', ',').replace(',00', '') : '';
$('orcamento').value = textoOrcamento();
// Grava enquanto se escreve, porque mudar de aba pode não disparar o evento change.
$('orcamento').oninput = e => {
  const v = lerValor(e.target.value);
  if (v || !e.target.value.trim()) guardarOrcamento(v);
};
$('orcamento').onchange = e => {
  const errado = e.target.value.trim() && !lerValor(e.target.value);
  avisar(errado ? 'Escreve um valor válido, por exemplo 500.' : orcamento ? 'Orçamento guardado' : 'Sem orçamento');
  e.target.value = textoOrcamento();
};

/* ---------- modo escuro ---------- */
$('escuro').onchange = e => {
  try { localStorage.setItem('gastos-tema', e.target.checked ? 'escuro' : 'claro'); }
  catch { e.target.checked = !e.target.checked; return avisar('Não foi possível guardar a escolha.'); }
  aplicarTema();
};
temaSistema.addEventListener('change', () => { $('escuro').checked = aplicarTema(); });
$('escuro').checked = aplicarTema();

/* ---------- cópia de segurança ---------- */
$('exportar').onclick = async () => {
  const nome = `gastos-${hoje()}.json`;
  const f = new File([JSON.stringify({ app: 'gastos', versao: 1, orcamento, recorrentes, despesas }, null, 1)], nome, { type: 'application/json' });
  if (navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(f), download: nome });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
$('importar').onclick = () => $('ficheiro').click();
$('ficheiro').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  let r;
  try { r = juntarCopia(despesas, await f.text(), recorrentes); }
  catch { return avisar('Este ficheiro não é uma cópia de segurança dos Gastos.'); }
  if (!guardar(r.despesas, r.recorrentes)) return;
  if (!orcamento && r.orcamento) { guardarOrcamento(r.orcamento); $('orcamento').value = textoOrcamento(); }
  avisar(`Despesas novas: ${r.novas}.` + (r.invalidas ? ` Ignoradas por serem inválidas: ${r.invalidas}.` : ''));
};

/* ---------- arranque ---------- */
// Outra janela gravou: usa os dados dela em vez de os substituir.
addEventListener('storage', e => { 
  if (e.key === CHAVE) despesas = ler(CHAVE, despesaValida);
  else if (e.key === CHAVE_REC) recorrentes = ler(CHAVE_REC, recorrenteValida);
  else return;
  desenhar();
 });
// A data vem do relógio do telemóvel. A app pode ficar aberta ou suspensa durante dias,
// por isso volta a vê-la ao regressar e a cada minuto.
function acompanharData() {
  if (document.hidden || hoje() === hojeVisto) return;
  hojeVisto = hoje();
  const antigo = mesAtual;
  mesAtual = hojeVisto.slice(0, 7);
  if (mes === antigo) mes = mesAtual;
  if (mesNoGrafico === antigo) { mesNoGrafico = mesAtual; diaNoGrafico = null; }
  desenhar();
  lancarEmAtraso();
}
document.addEventListener('visibilitychange', acompanharData);
setInterval(acompanharData, 60000);
$('instalar').hidden = navigator.standalone !== false; // só existe no iOS; false = aberto no Safari
desenhar(0);
lancarEmAtraso();
navigator.serviceWorker?.register('sw.js');
