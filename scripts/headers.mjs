// Os cabeçalhos têm uma fonte só, vercel.json. Aqui eles viram o arquivo `_headers`, que a Cloudflare lê da pasta publicada.

/** `rules`: a lista `headers` de vercel.json. Só o curinga do fim, “(.*)”, tem equivalente lá; outro padrão para o build. */
export function cloudflareHeaders(rules) {
  return `${rules.map(({ source, headers }) => {
    const path = source.replace(/\(\.\*\)$/, '*');
    if (/[()[\]\\|+?:]/.test(path)) throw new Error(`Sem equivalente em _headers: ${source}`);
    return [path, ...headers.map(({ key, value }) => `  ${key}: ${value}`)].join('\n');
  }).join('\n\n')}\n`;
}
