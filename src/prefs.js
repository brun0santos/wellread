// Preferências lidas do disco, sem tela. Elas podem ter vindo de um backup ou de outra versão: cada valor é conferido,
// e o que não for reconhecido fica no padrão. Sem isso, um valor estranho impediria o aplicativo de abrir, sempre.

/** Regras: recebem o valor guardado e devolvem o valor aceito, ou undefined. */
export const oneOf = (...values) => (v) => (values.includes(v) ? v : undefined);
export const keyOf = (o) => (v) => (typeof v === 'string' && Object.hasOwn(o, v) ? v : undefined);
export const flag = (v) => (typeof v === 'boolean' ? v : undefined);
export const between = (lo, hi) => (v) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
export const string = (max) => (v) => (typeof v === 'string' ? v.slice(0, max) : undefined);
/** Um objeto com regras próprias; o que faltar vem de `base`. */
export const group = (base, rules) => (v) => (v && typeof v === 'object' ? tidy(base, v, rules) : undefined);

/** Cópia de `base` com os valores de `saved` que têm regra e passam nela. */
export function tidy(base, saved, rules) {
  const out = { ...base };
  if (saved && typeof saved === 'object') for (const [k, rule] of Object.entries(rules)) {
    const v = Object.hasOwn(saved, k) ? rule(saved[k]) : undefined;
    if (v !== undefined) out[k] = v;
  }
  return out;
}
