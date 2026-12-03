import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '.env'), override: true });

const key = String(process.env.OPENAI_API_KEY || '').trim();
if (!key) {
  console.error('ERRO: OPENAI_API_KEY nao foi encontrada no arquivo .env.');
  process.exit(2);
}
if (!/^sk-[A-Za-z0-9_\-]+$/.test(key)) {
  console.error('ERRO: a chave informada nao possui o formato esperado (deve comecar com sk-).');
  process.exit(3);
}

try {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  const response = await fetch('https://api.openai.com/v1/models', {
    headers: { Authorization: `Bearer ${key}` },
    signal: controller.signal,
  });
  clearTimeout(timer);
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch {}

  if (!response.ok) {
    const message = data?.error?.message || text || `HTTP ${response.status}`;
    console.error(`ERRO DA OPENAI (${response.status}): ${message}`);
    if (response.status === 401) console.error('A chave foi recusada. Gere ou copie novamente a chave correta.');
    if (response.status === 429) console.error('A chave pode estar valida, mas a conta esta sem saldo, faturamento ou limite disponivel.');
    process.exit(4);
  }

  const ids = Array.isArray(data.data) ? data.data.map(item => item.id) : [];
  const imageModel = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1';
  console.log('CHAVE VALIDADA COM SUCESSO.');
  console.log(`Modelo de imagem configurado: ${imageModel}`);
  console.log(ids.includes(imageModel)
    ? 'O modelo de imagem aparece entre os modelos acessiveis.'
    : 'Aviso: a chave e valida, mas o modelo de imagem nao apareceu na listagem. A geracao pode exigir acesso ou faturamento ativo.');
} catch (error) {
  if (error?.name === 'AbortError') console.error('ERRO: a conexao com a OpenAI excedeu 30 segundos.');
  else console.error(`ERRO DE CONEXAO: ${error?.message || error}`);
  console.error('Verifique internet, firewall, antivirus, proxy ou bloqueio da rede.');
  process.exit(5);
}
