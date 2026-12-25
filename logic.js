// Regras da app, sem nada de ecrã, para poderem ser testadas com: node --test

// A ordem das cores foi validada para daltonismo; não trocar sem voltar a validar.
export const CATS = [
  { id: 'comida',      nome: 'Comida' },
  { id: 'transportes', nome: 'Transportes' },
  { id: 'casa',        nome: 'Casa' },
  { id: 'lazer',       nome: 'Lazer' },
  { id: 'saude',       nome: 'Saúde' },
  { id: 'compras',     nome: 'Compras' },
  { id: 'faculdade',   nome: 'Faculdade' },
  { id: 'outros',      nome: 'Outros' },
];

const MAX_CENT = 99_999_999; // 999 999,99 €

// "25", "25,5" ou "25.50 €" -> cêntimos; null se não for um valor válido.
// "1.234" é recusado de propósito: tanto podia ser 1,234 como 1234.
export function lerValor(texto) {
  const m = texto.replace(/[\s€]/g, '').match(/^(\d{1,6})(?:[.,](\d{1,2}))?$/);
  if (!m) return null;
  const cent = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return cent > 0 ? cent : null;
}

export const dataLocal = d =>
  `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function mudarMes(mes, delta) {
  const [a, m] = mes.split('-').map(Number);
  return dataLocal(new Date(a, m - 1 + delta, 1)).slice(0, 7);
}

function dataValida(s) {
  if (typeof s !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(s)) return false;
  const [a, m, d] = s.split('-').map(Number);
  return dataLocal(new Date(a, m - 1, d)) === s;
}

export const despesaValida = d =>
  !!d && typeof d.id === 'string' && d.id !== '' &&
  Number.isInteger(d.cent) && d.cent > 0 && d.cent <= MAX_CENT &&
  CATS.some(c => c.id === d.cat) && dataValida(d.data) &&
  typeof d.desc === 'string' && d.desc.length <= 100;

// Percentagens inteiras que somam sempre 100 (método dos maiores restos).
export function percentagens(valores) {
  const total = valores.reduce((s, v) => s + v, 0);
  if (!total) return valores.map(() => 0);
  const exatas = valores.map(v => v * 100 / total);
  const res = exatas.map(Math.floor);
  const falta = 100 - res.reduce((s, v) => s + v, 0);
  exatas.map((v, i) => [v - res[i], i]).sort((a, b) => b[0] - a[0])
    .slice(0, falta).forEach(([, i]) => res[i]++);
  return res;
}

// Categorias com gastos no mês, pela ordem fixa de CATS.
export function resumo(despesas, mes) {
  const doMes = despesas.filter(d => d.data.startsWith(mes + '-'));
  const grupos = CATS.map((c, i) => {
    const itens = doMes.filter(d => d.cat === c.id).sort((a, b) => b.data.localeCompare(a.data));
    return { ...c, cor: i + 1, itens, cent: itens.reduce((s, d) => s + d.cent, 0) };
  }).filter(g => g.cent);
  const pct = percentagens(grupos.map(g => g.cent));
  grupos.forEach((g, i) => { g.pct = pct[i]; });
  return { total: grupos.reduce((s, g) => s + g.cent, 0), doMes, grupos };
}

// Total de cada mês, do primeiro ao último, incluindo os que não têm gastos.
// A média só conta meses já terminados: o mês atual, a meio, puxava-a para baixo.
export function historico(despesas, mesAtual) {
  const totais = new Map([[mesAtual, 0]]);
  for (const d of despesas) {
    const m = d.data.slice(0, 7);
    totais.set(m, (totais.get(m) ?? 0) + d.cent);
  }
  const chaves = [...totais.keys()].sort();
  const meses = [];
  for (let m = chaves[0]; m <= chaves.at(-1); m = mudarMes(m, 1)) meses.push({ mes: m, cent: totais.get(m) ?? 0 });
  const passados = meses.filter(m => m.mes < mesAtual);
  const media = passados.length ? Math.round(passados.reduce((s, m) => s + m.cent, 0) / passados.length) : null;
  return { meses, passados, media };
}

/* Recorrentes: { id, cent, cat, desc, dia, ate }, em que ate é o último mês já lançado.
   Assim, uma despesa automática que o utilizador apague não volta a aparecer. */
export const recorrenteValida = r =>
  !!r && Number.isInteger(r.dia) && r.dia >= 1 && r.dia <= 31 &&
  dataValida(r.ate + '-01') && despesaValida({ ...r, data: r.ate + '-01' });

// Dia 31 num mês mais curto passa para o último dia desse mês.
export function proximaData(r) {
  const mes = mudarMes(r.ate, 1);
  const [a, m] = mes.split('-').map(Number);
  return `${mes}-${String(Math.min(r.dia, new Date(a, m, 0).getDate())).padStart(2, '0')}`;
}

// Lança as despesas recorrentes cuja data já chegou. O id fixo evita duplicados.
export function lancarRecorrentes(despesas, recorrentes, hoje) {
  const ids = new Set(despesas.map(d => d.id));
  const novas = [];
  const atualizadas = recorrentes.map(r => {
    let data;
    while ((data = proximaData(r)) <= hoje) {
      const mes = data.slice(0, 7), id = `rec-${r.id}-${mes}`;
      if (!ids.has(id)) novas.push({ id, cent: r.cent, cat: r.cat, desc: r.desc, data });
      r = { ...r, ate: mes };
    }
    return r;
  });
  return { despesas: [...despesas, ...novas], recorrentes: atualizadas, novas };
}

// Total previsto para o fim do mês: o que já está registado, mais as recorrentes por lançar,
// mais o ritmo diário dos outros gastos. null nos primeiros dias, em que o ritmo ainda não diz nada.
export function previsao(despesas, recorrentes, hoje) {
  const mes = hoje.slice(0, 7), dia = Number(hoje.slice(8));
  const doMes = despesas.filter(d => d.data.startsWith(mes + '-'));
  if (dia < 5 || !doMes.length) return null;
  const [a, m] = mes.split('-').map(Number);
  const fixa = d => d.id.startsWith('rec-') || recorrentes.some(r => r.id === d.id);
  const soma = l => l.reduce((s, d) => s + d.cent, 0);
  const ritmo = soma(doMes.filter(d => !fixa(d) && d.data <= hoje)) / dia;
  const porLancar = recorrentes.filter(r => proximaData(r).startsWith(mes + '-'));
  return soma(doMes) + soma(porLancar) + Math.round(ritmo * (new Date(a, m, 0).getDate() - dia));
}

const simples = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

// Procura na descrição e no nome da categoria, sem ligar a acentos nem maiúsculas.
export function procurar(despesas, texto) {
  const t = simples(texto);
  return despesas
    .filter(d => simples(d.desc).includes(t) || simples(CATS.find(c => c.id === d.cat).nome).includes(t))
    .sort((a, b) => b.data.localeCompare(a.data));
}

// Gasto acumulado em cada dia do mês (dias anteriores + o próprio); a posição 0 é o dia 1.
export function acumuladoPorDia(despesas, mes) {
  const [a, m] = mes.split('-').map(Number);
  const dias = Array(new Date(a, m, 0).getDate()).fill(0);
  for (const d of despesas) if (d.data.startsWith(mes + '-')) dias[Number(d.data.slice(8)) - 1] += d.cent;
  let soma = 0;
  return dias.map(cent => soma += cent);
}

export const orcamentoValido = v => Number.isInteger(v) && v > 0 && v <= MAX_CENT;

// Junta uma cópia de segurança às despesas atuais, sem apagar nem alterar nenhuma.
export function juntarCopia(atuais, texto, recAtuais = []) {
  const copia = JSON.parse(texto);
  const lidas = copia?.despesas;
  if (!Array.isArray(lidas)) throw new Error('formato desconhecido');
  const mapa = new Map(atuais.map(d => [d.id, d]));
  let novas = 0, invalidas = 0;
  for (const d of lidas) {
    if (!despesaValida(d)) invalidas++;
    else if (!mapa.has(d.id)) {
      mapa.set(d.id, { id: d.id, cent: d.cent, cat: d.cat, desc: d.desc, data: d.data });
      novas++;
    }
  }
  const recs = new Map(recAtuais.map(r => [r.id, r]));
  for (const r of Array.isArray(copia.recorrentes) ? copia.recorrentes : []) {
    if (!recorrenteValida(r)) invalidas++;
    else if (!recs.has(r.id)) recs.set(r.id, { id: r.id, cent: r.cent, cat: r.cat, desc: r.desc, dia: r.dia, ate: r.ate });
  }
  return { despesas: [...mapa.values()], recorrentes: [...recs.values()], novas, invalidas, orcamento: orcamentoValido(copia.orcamento) ? copia.orcamento : null };
}
