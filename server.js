import express from 'express';
import dotenv from 'dotenv';
import OpenAI, { toFile } from 'openai';
import multer from 'multer';
import archiver from 'archiver';
import fs from 'fs';
import fsp from 'fs/promises';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import net from 'net';
import { mountPrintStudio } from './print-studio.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '.env') });
const app = express();
const APP_VERSION = '8.7.5';
app.disable('x-powered-by');
app.set('trust proxy', 1);
const IS_CLOUD = Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RENDER || process.env.FLY_APP_NAME || process.env.NODE_ENV === 'production');
app.use((req,res,next)=>{
  res.setHeader('Cache-Control','no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma','no-cache');
  res.setHeader('Expires','0');
  res.setHeader('X-Content-Type-Options','nosniff');
  next();
});
const PREFERRED_PORT = Number(process.env.PORT || 3000);
const RUNTIME_PORT_FILE = path.join(__dirname, 'runtime-port.txt');
const STORAGE_ROOT = process.env.STORAGE_ROOT ? path.resolve(process.env.STORAGE_ROOT) : path.join(__dirname, 'storage');
const STORAGE = path.join(STORAGE_ROOT, 'projects');
const ADMIN_GENERATIONS = path.join(STORAGE_ROOT, 'admin-generations');
const ADMIN_GENERATIONS_INDEX_FILE = path.join(ADMIN_GENERATIONS, 'admin-index.json');
const USERS_FILE = path.join(STORAGE_ROOT, 'users.json');
const SESSION_SECRET_FILE = path.join(STORAGE_ROOT, '.session-secret');
await fsp.mkdir(STORAGE, { recursive: true });
await fsp.mkdir(ADMIN_GENERATIONS, { recursive: true });
app.use(express.json({ limit: '30mb' }));
app.use(express.urlencoded({ extended: false }));
async function getSessionSecret() {
  if (process.env.SESSION_SECRET?.trim()) return process.env.SESSION_SECRET.trim();
  try { return (await fsp.readFile(SESSION_SECRET_FILE, 'utf8')).trim(); } catch {}
  const generated = crypto.randomBytes(48).toString('hex');
  await fsp.mkdir(path.dirname(SESSION_SECRET_FILE), { recursive: true });
  await fsp.writeFile(SESSION_SECRET_FILE, generated, 'utf8');
  return generated;
}
const sessionSecret = await getSessionSecret();
function createAuthToken(user) {
  const payload = Buffer.from(JSON.stringify({ userId: user.id, exp: Date.now() + 12 * 60 * 60 * 1000 })).toString('base64url');
  const signature = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}
function verifyAuthToken(token) {
  try {
    const [payload, signature] = String(token || '').split('.');
    if (!payload || !signature) return null;
    const expected = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
    if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.userId || !data.exp || Date.now() > data.exp) return null;
    return data;
  } catch { return null; }
}
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}
function tokenFromRequest(req) {
  const auth = String(req.headers.authorization || '');
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return parseCookies(req).mia_auth || String(req.query?.token || '').trim();
}
function setAuthCookie(res, token) {
  const secure = IS_CLOUD ? '; Secure' : '';
  res.setHeader('Set-Cookie', `mia_auth=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${12 * 60 * 60}${secure}`);
}
function clearAuthCookie(res) {
  const secure = IS_CLOUD ? '; Secure' : '';
  res.setHeader('Set-Cookie', `mia_auth=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}
app.get('/health', (req, res) => res.json({ ok: true, app: 'MIA Logo Studio', version: APP_VERSION, environment: IS_CLOUD ? 'cloud' : 'local', port: Number(process.env.ACTIVE_PORT||process.env.PORT||0) || undefined }));
app.use((req,res,next)=>{ if(req.path.endsWith('.js')||req.path.endsWith('.css')||req.path.endsWith('.html')) res.set('Cache-Control','no-store, no-cache, must-revalidate'); next(); });
app.use('/assets/mockup-templates',(req,res,next)=>{res.set('Cache-Control','no-store, no-cache, must-revalidate');next();});
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

const safe = value => String(value || 'projeto').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 60) || 'projeto';
const nowId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const hasKey = () => Boolean(process.env.OPENAI_API_KEY?.trim());
const ai = () => new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 300000, maxRetries: 0 });
const MOCKUP_TEMPLATE_DIR = path.join(__dirname, 'public', 'assets', 'mockup-templates');
const MOCKUP_PROFESSIONS = [
  { id: 'veterinario', name: 'Veterinário' },
  { id: 'advogado', name: 'Advogado' },
  { id: 'agronomo', name: 'Agrônomo' },
  { id: 'contador', name: 'Contador' },
  { id: 'corretor-imoveis', name: 'Corretor de Imóveis' },
  { id: 'dentista', name: 'Dentista' },
  { id: 'eletricista', name: 'Eletricista' },
  { id: 'esteticista', name: 'Esteticista' },
  { id: 'fisioterapeuta', name: 'Fisioterapeuta' },
  { id: 'fonoaudiologo', name: 'Fonoaudiólogo' },
  { id: 'fotografo', name: 'Fotógrafo' },
  { id: 'jardinagem', name: 'Jardinagem' },
  { id: 'medico', name: 'Médico' },
  { id: 'nutricionista', name: 'Nutricionista' },
  { id: 'personal-trainer', name: 'Personal Trainer' },
  { id: 'psicologo', name: 'Psicólogo' },
  { id: 'seguranca-trabalho', name: 'Segurança do Trabalho' },
  { id: 'taxista', name: 'Taxista' }
];

const VETERINARY_IDENTITY_DIRECTION = 'Esta imagem é a base veterinária oficial e deve permanecer como molde técnico bloqueado. Preserve exatamente material, páginas, formato, perspectiva, cenário, margens, campos, textos técnicos, tabelas, linhas, colunas e dimensões. Troque somente logotipo e dados da marca; extraia a paleta do logotipo aprovado e aplique-a também às faixas, cabeçalhos, bordas, linhas e preenchimentos já existentes das tabelas, sem mudar sua estrutura. A marca-d’água deve ficar apenas no fundo do material, atrás do conteúdo funcional.';
const veterinarianTemplate = ({ id, name, category, filename, description, identityDirection = '' }) => ({
  id,
  name,
  category,
  filename,
  description,
  profession: 'veterinario',
  professionName: 'Veterinário',
  identityDirection: `${VETERINARY_IDENTITY_DIRECTION}${identityDirection ? ` ${identityDirection}` : ''}`
});

const VETERINARY_MOCKUP_TEMPLATES = [
  veterinarianTemplate({
    id: 'veterinario-cartao-visita',
    name: 'Cartão de visita — frente e verso',
    category: 'Cartão de visita',
    filename: 'veterinario-cartao-visita.png',
    description: 'Duas faces em perspectiva sobre madeira.'
  }),
  veterinarianTemplate({
    id: 'veterinario-anamnese',
    name: 'Anamnese veterinária',
    category: 'Ficha clínica',
    filename: 'veterinario-anamnese.png',
    description: 'Frente e verso com questionário clínico completo.'
  }),
  veterinarianTemplate({
    id: 'veterinario-pasta',
    name: 'Pasta personalizada',
    category: 'Pasta',
    filename: 'veterinario-pasta.png',
    description: 'Pasta profissional aberta e fechada.'
  }),
  veterinarianTemplate({
    id: 'veterinario-carteira-vacinacao-painel',
    name: 'Carteira de vacinação — painel completo',
    category: 'Carteira de vacinação',
    filename: 'veterinario-carteira-vacinacao-painel.png',
    description: 'Capa, cadastro, calendários e páginas internas.'
  }),
  veterinarianTemplate({
    id: 'veterinario-carteira-vacinacao-aberta',
    name: 'Carteirinha de vacinação — aberta',
    category: 'Carteira de vacinação',
    filename: 'veterinario-carteira-vacinacao-aberta.png',
    description: 'Dados pessoais, registro de vacinas e capa.'
  }),
  veterinarianTemplate({
    id: 'veterinario-receituario-timbrado',
    name: 'Receituário timbrado',
    category: 'Receituário',
    filename: 'veterinario-receituario-timbrado.png',
    description: 'Folha profissional com cabeçalho e rodapé.'
  }),
  veterinarianTemplate({
    id: 'veterinario-termo-banho-tosa',
    name: 'Termo de retirada — banho e tosa',
    category: 'Termos veterinários',
    filename: 'veterinario-termo-banho-tosa.png',
    description: 'Termo de retirada de animal do serviço.'
  }),
  veterinarianTemplate({
    id: 'veterinario-termo-eutanasia',
    name: 'Termo de responsabilidade — eutanásia',
    category: 'Termos veterinários',
    filename: 'veterinario-termo-eutanasia.png',
    description: 'Documento de autorização e responsabilidade.'
  }),
  veterinarianTemplate({
    id: 'veterinario-termo-internacao',
    name: 'Termo de autorização — internação',
    category: 'Termos veterinários',
    filename: 'veterinario-termo-internacao.png',
    description: 'Autorização para internação e tratamento.'
  }),
  veterinarianTemplate({
    id: 'veterinario-termo-cirurgico',
    name: 'Termo de consentimento cirúrgico',
    category: 'Termos veterinários',
    filename: 'veterinario-termo-cirurgico.png',
    description: 'Consentimento anestésico e cirúrgico.'
  }),
  veterinarianTemplate({
    id: 'veterinario-requisicao-exames',
    name: 'Requisição de exames laboratoriais',
    category: 'Exames',
    filename: 'veterinario-requisicao-exames.png',
    description: 'Formulário completo para solicitação de exames.'
  }),
  veterinarianTemplate({
    id: 'veterinario-recibo',
    name: 'Recibo veterinário',
    category: 'Recibo',
    filename: 'veterinario-recibo.png',
    description: 'Bloco de recibos em perspectiva.'
  }),
  veterinarianTemplate({
    id: 'veterinario-receituario-simples',
    name: 'Receituário simples',
    category: 'Receituário',
    filename: 'veterinario-receituario-simples.png',
    description: 'Folha de prescrição com área livre.'
  }),
  veterinarianTemplate({
    id: 'veterinario-planejamento-semanal',
    name: 'Planejamento semanal',
    category: 'Planejamento',
    filename: 'veterinario-planejamento-semanal.png',
    description: 'Planner horizontal com grade semanal.'
  }),
  veterinarianTemplate({
    id: 'veterinario-ficha-atendimento',
    name: 'Ficha de atendimento veterinário',
    category: 'Ficha clínica',
    filename: 'veterinario-ficha-atendimento.png',
    description: 'Frente e verso com tabelas funcionais.'
  }),
  veterinarianTemplate({
    id: 'veterinario-encaminhamento',
    name: 'Encaminhamento veterinário',
    category: 'Encaminhamento',
    filename: 'veterinario-encaminhamento.png',
    description: 'Formulário profissional de encaminhamento.'
  }),
  veterinarianTemplate({
    id: 'veterinario-receituario-controle-especial',
    name: 'Receituário de controle especial',
    category: 'Receituário',
    filename: 'veterinario-receituario-controle-especial.png',
    description: 'Bloco especial com campos legais preservados.'
  }),
  veterinarianTemplate({
    id: 'veterinario-cartao-digital',
    name: 'Cartão digital para celular',
    category: 'Material digital',
    filename: 'veterinario-cartao-digital.png',
    description: 'Tela de contatos e redes sociais no smartphone.'
  }),
  veterinarianTemplate({
    id: 'veterinario-atestado-viagem',
    name: 'Atestado de saúde para viagem',
    category: 'Atestado',
    filename: 'veterinario-atestado-viagem.png',
    description: 'Atestado para viagem de cães e gatos.'
  })
];

const IMPORTED_MOCKUP_ROOT = path.join(MOCKUP_TEMPLATE_DIR, 'professions');
const GENERIC_IDENTITY_DIRECTION = professionName => `Esta imagem pertence exclusivamente ao banco de modelos da profissão ${professionName}. Use-a como molde técnico bloqueado e não misture elementos, textos, símbolos nem materiais de outras profissões. Preserve exatamente produto, quantidade de peças, conteúdo funcional, tabelas, linhas, campos, proporções, cenário e perspectiva. Troque somente logotipo, dados comerciais e a camada de identidade visual; aplique a paleta do logotipo também nos elementos gráficos e tabelas já existentes, sem alterar sua estrutura. A marca-d'água deve permanecer somente no fundo do material, atrás do conteúdo.`;
const MATERIAL_LABELS = [
  ['cartao-de-visita','Cartão de visita'],
  ['cartao-digital','Cartão digital'],
  ['cartao-de-agendamento','Cartão de agendamento'],
  ['cartao-agendamento','Cartão de agendamento'],
  ['bloco-controle-especial','Receituário de controle especial'],
  ['bloco-plano-tratamento','Plano de tratamento'],
  ['bloco-ficha-clinica','Ficha clínica'],
  ['bloco-pedido-exame','Pedido de exame'],
  ['bloco-receituario','Receituário'],
  ['bloco-atestado','Atestado'],
  ['bloco-declaracao','Declaração'],
  ['bloco-encaminhamento','Encaminhamento'],
  ['bloco-recibo','Recibo'],
  ['bloco-controle-sessoes','Controle de sessões'],
  ['bloco-timbrado','Papel timbrado'],
  ['ficha-anamnese','Ficha de anamnese'],
  ['ficha-avaliacao','Ficha de avaliação'],
  ['ficha-evolucao','Ficha de evolução'],
  ['prontuario-odontologico','Prontuário odontológico'],
  ['registro-de-acompanhamento','Registro de acompanhamento'],
  ['pasta-personalizada','Pasta personalizada'],
  ['pasta-documentos','Pasta para documentos'],
  ['pasta-orelha','Pasta personalizada'],
  ['envelope-personalizado','Envelope personalizado'],
  ['planner','Planner'],
  ['timbrado','Papel timbrado']
];

function importedMaterialLabel(filename) {
  const normalized=String(filename||'').toLowerCase();
  return MATERIAL_LABELS.find(([token])=>normalized.includes(token))?.[1]||'Material profissional';
}

function importedTemplateId(professionId,filename,index) {
  const stem=String(filename||'material')
    .replace(/\.[^.]+$/,'')
    .replace(/-\d+x\d+$/i,'')
    .replace(/-\d[\da-z_-]*(?:-\d+)?$/i,'')
    .replace(/[^a-z0-9]+/gi,'-')
    .replace(/^-+|-+$/g,'')
    .toLowerCase();
  return `${professionId}-${stem||`material-${index+1}`}`;
}

function loadImportedMockupTemplates() {
  const imported=[];
  const usedIds=new Set(VETERINARY_MOCKUP_TEMPLATES.map(template=>template.id));
  for(const profession of MOCKUP_PROFESSIONS){
    if(profession.id==='veterinario')continue;
    const professionDir=path.join(IMPORTED_MOCKUP_ROOT,profession.id);
    if(!fs.existsSync(professionDir))continue;
    const filenames=fs.readdirSync(professionDir)
      .filter(filename=>/\.(?:jpe?g|png|webp)$/i.test(filename))
      .sort((a,b)=>a.localeCompare(b,'pt-BR'));
    filenames.forEach((filename,index)=>{
      let id=importedTemplateId(profession.id,filename,index);
      if(usedIds.has(id))id=`${id}-${index+1}`;
      usedIds.add(id);
      const label=importedMaterialLabel(filename);
      imported.push({
        id,
        name:label,
        category:label,
        filename:path.posix.join('professions',profession.id,filename),
        description:`Modelo oficial de ${label.toLowerCase()} para ${profession.name}.`,
        profession:profession.id,
        professionName:profession.name,
        identityDirection:GENERIC_IDENTITY_DIRECTION(profession.name)
      });
    });
  }
  return imported;
}

const MOCKUP_TEMPLATES = [...VETERINARY_MOCKUP_TEMPLATES,...loadImportedMockupTemplates()];

const MOCKUP_KIT_IDS = [
  'veterinario-cartao-visita',
  'veterinario-receituario-timbrado',
  'veterinario-carteira-vacinacao-painel',
  'veterinario-ficha-atendimento',
  'veterinario-planejamento-semanal'
];
const MOCKUP_KIT_BASE_FILENAME = 'veterinario-kit-base-5-materiais.png';

const publicMockupTemplate = template => ({
  id: template.id,
  name: template.name,
  category: template.category,
  description: template.description,
  profession: template.profession,
  professionName: template.professionName,
  url: `/assets/mockup-templates/${String(template.filename).split('/').map(encodeURIComponent).join('/')}?v=${encodeURIComponent(APP_VERSION)}`,
  kitRecommended: MOCKUP_KIT_IDS.includes(template.id)
});

function friendlyApiError(error) {
  const status = Number(error?.status || error?.response?.status || 500);
  const code = error?.code || error?.error?.code || '';
  const raw = String(error?.error?.message || error?.message || 'Erro desconhecido na API.');
  let message = raw;
  if (status === 401 || code === 'invalid_api_key') message = 'A chave da API é inválida ou foi copiada incompleta. Use ALTERAR_CHAVE.bat e cole uma chave válida.';
  else if (status === 429 && /quota|billing|credit/i.test(raw)) message = 'A conta da API está sem créditos, sem faturamento ativo ou atingiu o limite de uso. Verifique Billing e Usage na plataforma da OpenAI.';
  else if (status === 429) message = 'A API está temporariamente no limite de solicitações. Aguarde alguns instantes e tente novamente.';
  else if (status === 403 || /organization.*verified|verification/i.test(raw)) message = 'A organização ou o projeto da API ainda não tem permissão para gerar imagens. Verifique a organização, o projeto e a verificação na plataforma da OpenAI.';
  else if (/model.*not found|does not exist|access to model/i.test(raw)) message = `O modelo configurado não está disponível para esta chave. Modelo atual: ${process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2'}.`;
  else if (/unsupported mimetype|application\/octet-stream|invalid file.*image/i.test(raw)) message = 'A imagem de referência não foi enviada corretamente. A V8 converte automaticamente propostas e referências para PNG antes da edição.';
  else if (/content policy|safety system/i.test(raw)) message = 'A solicitação foi bloqueada pelas regras de segurança da API. Ajuste o briefing ou as referências e tente novamente.';
  else if (/fetch failed|network|ECONN|ENOTFOUND|ETIMEDOUT|timeout/i.test(raw)) message = 'Não foi possível conectar à API da OpenAI. Verifique internet, antivírus, firewall ou proxy.';
  return { status: status >= 400 && status < 600 ? status : 500, code, message, technical: raw };
}

const SUPPORTED_IMAGE_MIMES = new Set(['image/png','image/jpeg','image/webp']);

async function inspectAndNormalizeImage(inputPath, label='imagem') {
  if (!fs.existsSync(inputPath)) {
    const error = new Error(`${label} não encontrada no servidor.`);
    error.status = 409;
    throw error;
  }
  let metadata;
  try {
    metadata = await sharp(inputPath, { failOn: 'error' }).metadata();
  } catch {
    const error = new Error(`${label} está corrompida ou não é uma imagem válida.`);
    error.status = 415;
    throw error;
  }
  const format = String(metadata.format || '').toLowerCase();
  const mime = format === 'png' ? 'image/png' : format === 'jpeg' || format === 'jpg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : '';
  if (!SUPPORTED_IMAGE_MIMES.has(mime)) {
    const error = new Error(`${label} usa um formato não suportado. Use PNG, JPG ou WEBP.`);
    error.status = 415;
    throw error;
  }
  const normalizedPath = `${inputPath}.openai-normalized.png`;
  await sharp(inputPath, { failOn: 'error' })
    .rotate()
    .flatten({ background: '#ffffff' })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(normalizedPath);
  const buffer = await fsp.readFile(normalizedPath);
  return {
    upload: await toFile(buffer, path.basename(inputPath).replace(/\.[^.]+$/, '') + '.png', { type: 'image/png' }),
    normalizedPath,
    originalMime: mime,
    width: metadata.width || null,
    height: metadata.height || null
  };
}

async function withOpenAIImage(inputPath, label, callback) {
  const prepared = await inspectAndNormalizeImage(inputPath, label);
  try {
    return await callback(prepared.upload, prepared);
  } finally {
    await fsp.rm(prepared.normalizedPath, { force: true }).catch(() => {});
  }
}

async function prepareOpenAIReferenceInput(inputPath, label='imagem') {
  if (!fs.existsSync(inputPath)) {
    const error = new Error(`${label} não encontrada no servidor.`);
    error.status = 409;
    throw error;
  }
  const normalizedPath = path.join(os.tmpdir(), `mia-image-input-${nowId()}.png`);
  try {
    await sharp(inputPath, { failOn: 'error', density: 150 })
      .rotate()
      .flatten({ background: '#ffffff' })
      .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
      .png({ compressionLevel: 9, adaptiveFiltering: true })
      .toFile(normalizedPath);
    const buffer = await fsp.readFile(normalizedPath);
    return {
      upload: await toFile(
        buffer,
        `${safe(path.parse(inputPath).name)}.png`,
        { type: 'image/png' }
      ),
      normalizedPath
    };
  } catch (error) {
    await fsp.rm(normalizedPath, { force: true }).catch(() => {});
    if (error?.status) throw error;
    const invalid = new Error(`${label} está corrompida ou não pôde ser preparada.`);
    invalid.status = 415;
    throw invalid;
  }
}

async function withOpenAIImageInputs(inputs, callback) {
  const prepared = [];
  try {
    for (const input of inputs) {
      prepared.push(await prepareOpenAIReferenceInput(input.path, input.label));
    }
    return await callback(prepared.map(item => item.upload));
  } finally {
    await Promise.all(prepared.map(item => fsp.rm(item.normalizedPath, { force: true }).catch(() => {})));
  }
}

async function saveImageResult(response, output, label='imagem') {
  const item = response?.data?.[0];
  if (item?.b64_json) await fsp.writeFile(output, Buffer.from(item.b64_json, 'base64'));
  else if (item?.url) {
    const r = await fetch(item.url);
    if (!r.ok) throw new Error(`Falha ao baixar ${label}: HTTP ${r.status}`);
    await fsp.writeFile(output, Buffer.from(await r.arrayBuffer()));
  } else throw new Error(`A API não retornou ${label}.`);
  try { await sharp(output, { failOn: 'error' }).metadata(); }
  catch { await fsp.rm(output, { force: true }).catch(() => {}); throw new Error(`A API retornou ${label} em um arquivo inválido.`); }
}
const projectDir = id => path.join(STORAGE, safe(id));
const metaPath = id => path.join(projectDir(id), 'project.json');
const readJson = async (file, fallback = {}) => { try { return JSON.parse(await fsp.readFile(file, 'utf8')); } catch { return fallback; } };
const writeJson = async (file, data) => { await fsp.mkdir(path.dirname(file), { recursive: true }); await fsp.writeFile(file, JSON.stringify(data, null, 2), 'utf8'); };
const readAdminGenerationsIndex = async () => {
  const value=await readJson(ADMIN_GENERATIONS_INDEX_FILE,{clients:{},projects:{}});
  return {
    clients:value?.clients&&typeof value.clients==='object'?value.clients:{},
    projects:value?.projects&&typeof value.projects==='object'?value.projects:{}
  };
};
const writeAdminGenerationsIndex = async value => writeJson(ADMIN_GENERATIONS_INDEX_FILE,{
  version:1,
  clients:value.clients||{},
  projects:value.projects||{},
  updatedAt:new Date().toISOString()
});

const adminClientFolderName = userId => `cliente-${safe(userId || 'sem-cliente')}`;
const adminProjectFolderName = projectId => `projeto-${safe(projectId)}`;
const adminClientDir = userId => path.join(ADMIN_GENERATIONS, adminClientFolderName(userId));
const adminProjectDir = project => path.join(adminClientDir(project.userId), adminProjectFolderName(project.id));

async function mirrorAdminAsset(source, destination) {
  if (!source || !fs.existsSync(source)) return false;
  await fsp.mkdir(path.dirname(destination), { recursive: true });
  try {
    await fsp.link(source, destination);
  } catch (error) {
    if (error?.code === 'EEXIST') return true;
    await fsp.copyFile(source, destination);
  }
  return true;
}

async function syncProjectToAdminGenerations(project) {
  if (!project?.id) return null;
  const archiveDir = adminProjectDir(project);
  const folders = {
    proposals: path.join(archiveDir, '01-propostas-geradas'),
    approved: path.join(archiveDir, '02-logotipo-aprovado'),
    mockups: path.join(archiveDir, '03-mockups-gerados'),
    finals: path.join(archiveDir, '04-arquivos-finais-adm'),
    quotes: path.join(archiveDir, '05-solicitacoes-orcamento')
  };
  await Promise.all(Object.values(folders).map(folder => fsp.mkdir(folder, { recursive: true })));

  for (const generation of project.generations || []) {
    if (!generation?.filename) continue;
    const source = path.join(projectDir(project.id), 'generated', generation.filename);
    await mirrorAdminAsset(source, path.join(folders.proposals, generation.filename));
  }

  const approved = (project.generations || []).find(item => item.id === project.approvedGenerationId);
  if (approved?.filename) {
    const source = path.join(projectDir(project.id), 'generated', approved.filename);
    await mirrorAdminAsset(source, path.join(folders.approved, approved.filename));
  }

  for (const mockup of project.mockups || []) {
    if (!mockup?.filename) continue;
    const source = path.join(projectDir(project.id), 'mockups', mockup.filename);
    await mirrorAdminAsset(source, path.join(folders.mockups, mockup.filename));
  }

  for(const quote of project.quotes||[]){
    const filename=`${safe(quote.id)}.json`;
    const source=path.join(projectDir(project.id),'quotes',filename);
    await mirrorAdminAsset(source,path.join(folders.quotes,filename));
  }

  const approvedDir = path.join(projectDir(project.id), 'approved');
  for (const relative of [
    project.printFile?.filename ? path.join('print', project.printFile.filename) : '',
    project.printFile?.jpg ? path.join('print', project.printFile.jpg) : '',
    project.printFile?.pdf ? path.join('print', project.printFile.pdf) : '',
    'logo-aprovado-refinado.png'
  ].filter(Boolean)) {
    const source = path.join(approvedDir, relative);
    await mirrorAdminAsset(source, path.join(folders.finals, path.basename(relative)));
  }

  const manifest = {
    version: 1,
    client: {
      id: project.userId || null,
      name: project.clientName || 'Cliente não identificado',
      email: project.clientEmail || '',
      whatsapp: project.clientWhatsapp || ''
    },
    project: {
      id: project.id,
      name: project.name || 'Projeto sem nome',
      segment: project.segment || '',
      status: project.status || 'briefing',
      approvedGenerationId: project.approvedGenerationId || null,
      finalizationStatus: project.finalizationStatus || null,
      createdAt: project.createdAt || null,
      updatedAt: project.updatedAt || null
    },
    totals: {
      proposals: (project.generations || []).length,
      approvedLogos: approved ? 1 : 0,
      mockups: (project.mockups || []).length,
      finalFiles: [project.printFile?.filename, project.printFile?.jpg, project.printFile?.pdf].filter(Boolean).length,
      quotes:(project.quotes||[]).length
    },
    folders: {
      proposals: '01-propostas-geradas',
      approved: '02-logotipo-aprovado',
      mockups: '03-mockups-gerados',
      finals: '04-arquivos-finais-adm',
      quotes:'05-solicitacoes-orcamento'
    },
    syncedAt: new Date().toISOString()
  };
  await writeJson(path.join(archiveDir, 'manifesto.json'), manifest);
  return {
    relativePath: path.relative(STORAGE_ROOT, archiveDir).replace(/\\/g, '/'),
    manifest
  };
}


const readUsers = async () => readJson(USERS_FILE, []);
const writeUsers = async users => writeJson(USERS_FILE, users);
async function ensureAdmin() {
  const users = await readUsers();
  if (users.some(u => u.role === 'admin')) return;
  const email = String(process.env.ADMIN_EMAIL || 'admin@multixprint.com').toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || 'MIAadmin123!');
  users.push({ id: nowId(), name: 'Administrador MultixPrint', email, passwordHash: await bcrypt.hash(password, 12), role: 'admin', active: true, mustChangePassword: true, createdAt: new Date().toISOString() });
  await writeUsers(users);
  console.log(`Login ADM inicial: ${email} | senha: ${password}`);
}
await ensureAdmin();
const publicUser = u => u ? ({ id:u.id, name:u.name, email:u.email, whatsapp:u.whatsapp||'', role:u.role, active:u.active, mustChangePassword:!!u.mustChangePassword, createdAt:u.createdAt }) : null;
const requireAuth = async (req,res,next) => {
  const tokenData = verifyAuthToken(tokenFromRequest(req));
  const userId = tokenData?.userId;
  if (!userId) return res.status(401).json({error:'Faça login para continuar.'});
  const users = await readUsers();
  const user = users.find(u => u.id === userId && u.active);
  if (!user) return res.status(401).json({error:'Sessão inválida. Entre novamente.'});
  req.authUser = user;
  next();
};
const requireAdmin = async (req,res,next) => {
  const u = req.authUser || await currentUser(req);
  if(!u || u.role!=='admin') return res.status(403).json({error:'Acesso exclusivo do administrador.'});
  req.user=u; next();
};
async function currentUser(req){
  if (req.authUser) return req.authUser;
  const tokenData = verifyAuthToken(tokenFromRequest(req));
  const userId = tokenData?.userId;
  const users=await readUsers(); return users.find(u=>u.id===userId && u.active) || null;
}

async function authenticateCredentials(emailValue, passwordValue) {
  const email = String(emailValue || '').trim().toLowerCase();
  const password = String(passwordValue || '');
  const users = await readUsers();
  const user = users.find(u => u.email === email && u.active);
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) return null;
  return user;
}

app.get('/', async (req, res) => {
  const tokenData = verifyAuthToken(tokenFromRequest(req));
  if (tokenData) return res.redirect('/app');
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});
app.get('/login', (req, res) => res.redirect('/'));
app.post('/login', async (req, res) => {
  const user = await authenticateCredentials(req.body.email, req.body.password);
  if (!user) return res.redirect('/?erro=1');
  setAuthCookie(res, createAuthToken(user));
  return res.redirect('/app');
});
app.get('/app', requireAuth, (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/api/auth/me', requireAuth, async (req,res)=>res.json({user:publicUser(req.authUser)}));
app.post('/api/auth/login', async (req,res)=>{
  const user = await authenticateCredentials(req.body.email, req.body.password);
  if (!user) return res.status(401).json({error:'E-mail ou senha incorretos.'});
  const token = createAuthToken(user); setAuthCookie(res, token);
  res.json({user:publicUser(user)});
});
app.post('/api/auth/register', async (req,res)=>{
  const name=String(req.body.name||'').trim();
  const email=String(req.body.email||'').trim().toLowerCase();
  const password=String(req.body.password||'');
  const whatsapp=String(req.body.whatsapp||'').trim();
  if(name.length<2)return res.status(400).json({error:'Informe seu nome ou o nome da empresa.'});
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return res.status(400).json({error:'Informe um e-mail válido.'});
  if(!whatsapp)return res.status(400).json({error:'Informe um WhatsApp para contato.'});
  if(password.length<8)return res.status(400).json({error:'A senha deve ter pelo menos 8 caracteres.'});
  if(req.body.acceptTerms!==true)return res.status(400).json({error:'É necessário aceitar os termos para criar a conta.'});
  const users=await readUsers();
  if(users.some(u=>u.email===email))return res.status(409).json({error:'Já existe uma conta com este e-mail.'});
  const user={id:nowId(),name,email,whatsapp,passwordHash:await bcrypt.hash(password,12),role:'client',active:true,mustChangePassword:false,selfRegistered:true,acceptedTermsAt:new Date().toISOString(),createdAt:new Date().toISOString()};
  users.push(user);await writeUsers(users);
  const token=createAuthToken(user);setAuthCookie(res,token);
  res.status(201).json({user:publicUser(user)});
});
app.post('/api/auth/logout', (req,res)=>{ clearAuthCookie(res); res.json({ok:true}); });
app.get('/sair', (req,res)=>{ clearAuthCookie(res); res.redirect('/'); });
app.post('/api/auth/change-password', requireAuth, async(req,res)=>{
  const users=await readUsers(); const i=users.findIndex(u=>u.id===req.authUser.id); if(i<0)return res.status(404).json({error:'Usuário não encontrado.'});
  const password=String(req.body.password||''); if(password.length<8)return res.status(400).json({error:'A nova senha deve ter pelo menos 8 caracteres.'});
  users[i].passwordHash=await bcrypt.hash(password,12); users[i].mustChangePassword=false; users[i].updatedAt=new Date().toISOString(); await writeUsers(users); res.json({user:publicUser(users[i])});
});
app.get('/api/admin/users', requireAuth, requireAdmin, async(req,res)=>res.json({users:(await readUsers()).map(publicUser)}));
app.post('/api/admin/users', requireAuth, requireAdmin, async(req,res)=>{
  const users=await readUsers(); const email=String(req.body.email||'').trim().toLowerCase(); const password=String(req.body.password||''); const whatsapp=String(req.body.whatsapp||'').trim();
  if(!req.body.name||!email||password.length<8)return res.status(400).json({error:'Informe nome, e-mail e senha com pelo menos 8 caracteres.'});
  if(users.some(u=>u.email===email))return res.status(409).json({error:'Já existe um usuário com este e-mail.'});
  const u={id:nowId(),name:String(req.body.name).trim(),email,whatsapp,passwordHash:await bcrypt.hash(password,12),role:req.body.role==='admin'?'admin':'client',active:true,mustChangePassword:true,createdAt:new Date().toISOString()}; users.push(u); await writeUsers(users); res.json({user:publicUser(u)});
});
app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async(req,res)=>{
  const users=await readUsers(); const i=users.findIndex(u=>u.id===req.params.id); if(i<0)return res.status(404).json({error:'Usuário não encontrado.'});
  if(req.body.name!==undefined)users[i].name=String(req.body.name).trim(); if(req.body.whatsapp!==undefined)users[i].whatsapp=String(req.body.whatsapp).trim(); if(req.body.active!==undefined)users[i].active=!!req.body.active; if(req.body.role)users[i].role=req.body.role==='admin'?'admin':'client';
  if(req.body.password){if(String(req.body.password).length<8)return res.status(400).json({error:'A senha deve ter pelo menos 8 caracteres.'});users[i].passwordHash=await bcrypt.hash(String(req.body.password),12);users[i].mustChangePassword=true;}
  users[i].updatedAt=new Date().toISOString(); await writeUsers(users); res.json({user:publicUser(users[i])});
});

async function readAllProjects() {
  const entries=await fsp.readdir(STORAGE,{withFileTypes:true}).catch(()=>[]);
  const projects=[];
  for(const entry of entries){
    if(!entry.isDirectory())continue;
    const project=await readJson(path.join(STORAGE,entry.name,'project.json'),null);
    if(project)projects.push(project);
  }
  return projects;
}

function publicAdminGenerationProject(project, archive, adminMeta={}) {
  const approved=(project.generations||[]).find(item=>item.id===project.approvedGenerationId)||null;
  const finalFileCount=[project.printFile?.filename,project.printFile?.jpg,project.printFile?.pdf].filter(Boolean).length;
  const mockupFileCount=(project.mockups||[]).length;
  const timelineStage=project.finalizationStatus==='ready'?'finalized'
    :(project.mockups||[]).length?'mockups'
    :project.status==='approved'?'approved'
    :(project.generations||[]).length?'proposal'
    :'briefing';
  return {
    id:project.id,
    name:project.name||'Projeto sem nome',
    segment:project.segment||'',
    status:project.status||'briefing',
    createdAt:project.createdAt||null,
    updatedAt:project.updatedAt||null,
    approvedAt:project.approvedAt||null,
    finalizationStatus:project.finalizationStatus||null,
    timelineStage,
    adminMeta:{
      favorite:adminMeta.favorite===true,
      internalNotes:String(adminMeta.internalNotes||''),
      updatedAt:adminMeta.updatedAt||null
    },
    archiveFolder:archive?.relativePath||null,
    approvedLogo:approved?{
      id:approved.id,
      filename:approved.filename,
      mimeType:approved.mimeType,
      url:approved.url,
      createdAt:approved.createdAt
    }:null,
    proposals:(project.generations||[]).map(item=>({
      id:item.id,
      filename:item.filename,
      mimeType:item.mimeType,
      url:item.url,
      revision:item.revision||'',
      approved:item.id===project.approvedGenerationId,
      createdAt:item.createdAt
    })),
    mockups:(project.mockups||[]).map(item=>({
      id:item.id,
      templateId:item.templateId,
      templateName:item.templateName,
      filename:item.filename,
      mimeType:item.mimeType,
      url:item.url,
      width:item.width,
      height:item.height,
      createdAt:item.createdAt,
      singleComposite:item.singleComposite===true,
      materialCount:Number(item.materialCount)||1,
      outputImageCount:Number(item.outputImageCount)||1,
      imageGenerationCalls:Number(item.imageGenerationCalls)||0,
      kitMaterials:Array.isArray(item.kitMaterials)?item.kitMaterials:[]
    })),
    quotes:(project.quotes||[]).map(item=>({
      id:item.id,
      mockupId:item.mockupId,
      templateName:item.templateName,
      quantity:item.quantity,
      finish:item.finish,
      size:item.size,
      notes:item.notes,
      status:item.status,
      createdAt:item.createdAt,
      updatedAt:item.updatedAt||null
    })),
    totals:{
      proposals:(project.generations||[]).length,
      approvedLogos:approved?1:0,
      mockups:(project.mockups||[]).length,
      quotes:(project.quotes||[]).length,
      files:(project.generations||[]).length+(approved?1:0)+mockupFileCount+finalFileCount+(project.quotes||[]).length
    },
    finalFiles:project.finalizationStatus==='ready'?{
      jpgUrl:project.printJpgUrl||null,
      pdfUrl:project.printPdfUrl||null,
      downloadUrl:`/api/projects/${encodeURIComponent(project.id)}/download-approved`
    }:null,
    projectDownloadUrl:`/api/projects/${encodeURIComponent(project.id)}/download-all`,
    kitDownloadUrl:`/api/projects/${encodeURIComponent(project.id)}/download-kit`
  };
}

app.get('/api/admin/generations', requireAuth, requireAdmin, async(req,res,next)=>{
  try{
    const [users,projects,adminIndex]=await Promise.all([readUsers(),readAllProjects(),readAdminGenerationsIndex()]);
    const usersById=new Map(users.map(user=>[user.id,user]));
    const groups=new Map();
    for(const project of projects){
      const archive=await syncProjectToAdminGenerations(project);
      const user=usersById.get(project.userId);
      const clientId=project.userId||`sem-cliente-${safe(project.clientEmail||project.clientName)}`;
      if(!groups.has(clientId)){
        groups.set(clientId,{
          id:clientId,
          name:user?.name||project.clientName||'Cliente não identificado',
          email:user?.email||project.clientEmail||'',
          whatsapp:user?.whatsapp||project.clientWhatsapp||'',
          active:user?.active!==false,
          role:user?.role||'client',
          archived:adminIndex.clients?.[clientId]?.archived===true,
          archiveFolder:path.relative(STORAGE_ROOT,adminClientDir(project.userId)).replace(/\\/g,'/'),
          downloadUrl:`/api/admin/generations/clients/${encodeURIComponent(clientId)}/download`,
          projects:[]
        });
      }
      groups.get(clientId).projects.push(publicAdminGenerationProject(project,archive,adminIndex.projects?.[project.id]||{}));
    }
    const clients=[...groups.values()].map(client=>{
      client.projects.sort((a,b)=>Number(b.adminMeta.favorite)-Number(a.adminMeta.favorite)||String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
      client.totals={
        projects:client.projects.length,
        proposals:client.projects.reduce((sum,project)=>sum+project.proposals.length,0),
        approvedLogos:client.projects.filter(project=>project.approvedLogo).length,
        mockups:client.projects.reduce((sum,project)=>sum+project.mockups.length,0),
        finalProjects:client.projects.filter(project=>project.finalFiles).length,
        pendingFinalization:client.projects.filter(project=>project.approvedLogo&&!project.finalFiles).length,
        quotes:client.projects.reduce((sum,project)=>sum+project.quotes.length,0),
        files:client.projects.reduce((sum,project)=>sum+project.totals.files,0)
      };
      return client;
    }).sort((a,b)=>Number(a.archived)-Number(b.archived)||String(a.name).localeCompare(String(b.name),'pt-BR'));
    res.json({
      clients,
      totals:{
        clients:clients.length,
        projects:clients.reduce((sum,client)=>sum+client.totals.projects,0),
        approvedLogos:clients.reduce((sum,client)=>sum+client.totals.approvedLogos,0),
        mockups:clients.reduce((sum,client)=>sum+client.totals.mockups,0),
        pendingFinalization:clients.reduce((sum,client)=>sum+client.totals.pendingFinalization,0),
        quotes:clients.reduce((sum,client)=>sum+client.totals.quotes,0),
        files:clients.reduce((sum,client)=>sum+client.totals.files,0)
      }
    });
  }catch(error){next(error)}
});

app.patch('/api/admin/generations/projects/:projectId',requireAuth,requireAdmin,async(req,res,next)=>{
  try{
    const project=await readJson(metaPath(req.params.projectId),null);
    if(!project)return res.status(404).json({error:'Projeto não encontrado.'});
    const index=await readAdminGenerationsIndex();
    const current=index.projects[project.id]||{};
    index.projects[project.id]={
      ...current,
      favorite:req.body.favorite===undefined?current.favorite:req.body.favorite===true,
      internalNotes:req.body.internalNotes===undefined?String(current.internalNotes||''):cleanMockupField(req.body.internalNotes,2000),
      updatedAt:new Date().toISOString(),
      updatedBy:req.authUser.id
    };
    await writeAdminGenerationsIndex(index);
    res.json({ok:true,adminMeta:index.projects[project.id]});
  }catch(error){next(error)}
});

app.patch('/api/admin/generations/clients/:userId',requireAuth,requireAdmin,async(req,res,next)=>{
  try{
    const projects=(await readAllProjects()).filter(project=>(project.userId||`sem-cliente-${safe(project.clientEmail||project.clientName)}`)===req.params.userId);
    if(!projects.length)return res.status(404).json({error:'Cliente não encontrado no acervo.'});
    const index=await readAdminGenerationsIndex();
    const current=index.clients[req.params.userId]||{};
    index.clients[req.params.userId]={
      ...current,
      archived:req.body.archived===true,
      updatedAt:new Date().toISOString(),
      updatedBy:req.authUser.id
    };
    await writeAdminGenerationsIndex(index);
    res.json({ok:true,clientMeta:index.clients[req.params.userId]});
  }catch(error){next(error)}
});

app.get('/api/admin/generations/clients/:userId/download', requireAuth, requireAdmin, async(req,res,next)=>{
  try{
    const projects=(await readAllProjects()).filter(project=>(project.userId||`sem-cliente-${safe(project.clientEmail||project.clientName)}`)===req.params.userId);
    if(!projects.length)return res.status(404).send('Nenhuma pasta de geração encontrada para este cliente.');
    for(const project of projects)await syncProjectToAdminGenerations(project);
    const client=projects[0];
    const dir=adminClientDir(client.userId);
    if(!fs.existsSync(dir))return res.status(404).send('Pasta administrativa não encontrada.');
    res.attachment(`${safe(client.clientName||'cliente')}-geracoes-adm.zip`);
    const archive=archiver('zip',{zlib:{level:9}});
    archive.on('error',next);
    archive.pipe(res);
    archive.directory(dir,false);
    archive.finalize();
  }catch(error){next(error)}
});

app.use('/api/projects', requireAuth);
app.use('/api/projects/:id', async(req,res,next)=>{
  const p=await readJson(metaPath(req.params.id),null); if(!p)return next(); const u=await currentUser(req);
  if(!u)return res.status(401).json({error:'Faça login para continuar.'});
  if(u.role!=='admin' && p.userId!==u.id)return res.status(403).json({error:'Este projeto pertence a outro cliente.'}); req.user=u; req.project=p; next();
});
app.get('/storage/projects/:projectId/*', requireAuth, async(req,res)=>{
  const p=await readJson(metaPath(req.params.projectId),null); const u=await currentUser(req);
  if(!p || !u || (u.role!=='admin' && p.userId!==u.id))return res.status(403).send('Acesso negado');
  const relative=String(req.params[0]||'').replace(/\\/g,'/');
  if(u.role!=='admin' && !relative.startsWith('generated/') && !relative.startsWith('references/') && !relative.startsWith('mockups/'))return res.status(403).send('Arquivos finais disponíveis somente para o administrador.');
  const base=projectDir(req.params.projectId); const file=path.resolve(base,relative);
  if(!file.startsWith(path.resolve(base)+path.sep))return res.status(400).send('Caminho inválido');
  res.setHeader('Content-Disposition','inline');
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.sendFile(file,err=>{if(err&&!res.headersSent)res.status(err.statusCode||404).send('Arquivo não encontrado')});
});

const SYSTEM = `Você é MIA, diretora de branding da MultixPrint. Converse de forma natural, simples e humana, como em um chat profissional. Não use Markdown, asteriscos, hashtags, títulos com símbolos, listas decoradas ou blocos de código. Evite respostas longas e engessadas. Faça uma pergunta por vez quando precisar completar o briefing. Sua função é conduzir um briefing objetivo para criação de um logotipo completo em uma única imagem. Respeite referências sem copiar, proponha posicionamento e direção visual. Responda em português do Brasil. Não prometa vetor final nem registro de marca. Seja clara, comercial e prática.`;

const cleanChatText = value => String(value || '')
  .replace(/\*\*/g, '')
  .replace(/^#{1,6}\s*/gm, '')
  .replace(/^\s*[-•]\s+/gm, '')
  .replace(/```[\s\S]*?```/g, block => block.replace(/```\w*/g, '').replace(/```/g, ''))
  .replace(/\n{3,}/g, '\n\n')
  .trim();

app.get('/api/status', requireAuth, (req, res) => res.json({ ok: true, apiConfigured: hasKey(), textModel: process.env.OPENAI_TEXT_MODEL || 'gpt-4o-mini', imageModel: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2', version: APP_VERSION, environment: IS_CLOUD ? 'cloud' : 'local', storage: STORAGE, businessWhatsapp:String(process.env.BUSINESS_WHATSAPP||'').replace(/\D/g,'') }));
app.get('/api/mockup-templates', requireAuth, (req, res) => {
  res.set('Cache-Control','no-store, no-cache, must-revalidate');
  const professions=MOCKUP_PROFESSIONS.map(profession=>{
    const templateCount=MOCKUP_TEMPLATES.filter(template=>template.profession===profession.id).length;
    return {
      ...profession,
      templateCount,
      available:templateCount>0,
      hasKit:templateCount>=2
    };
  });
  res.json({ version:APP_VERSION, catalogVersion:'profissoes-104-v1', professions, templates: MOCKUP_TEMPLATES.map(publicMockupTemplate) });
});

let openAiStatusCache={checkedAt:0,state:'unknown',message:'Ainda não verificada.'};
app.get('/api/openai/status', requireAuth, async (req,res)=>{
  const configured=hasKey();
  const textModel=process.env.OPENAI_TEXT_MODEL || 'gpt-4o-mini';
  const imageModel=process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2';
  if(!configured) return res.json({ok:true,configured:false,connected:false,state:'not_configured',textModel,imageModel,message:'Chave da API não configurada.'});
  const force=String(req.query.force||'')==='1';
  if(!force && Date.now()-openAiStatusCache.checkedAt<60000 && openAiStatusCache.state!=='unknown') return res.json({ok:true,configured:true,connected:openAiStatusCache.state==='connected',textModel,imageModel,...openAiStatusCache});
  try{
    const timeout=new Promise((_,reject)=>setTimeout(()=>reject(Object.assign(new Error('Tempo limite ao validar a API.'),{code:'STATUS_TIMEOUT'})),8000));
    const result=await Promise.race([ai().models.list(),timeout]);
    const ids=(result?.data||[]).map(m=>m.id);
    openAiStatusCache={checkedAt:Date.now(),state:'connected',message:ids.includes(imageModel)?'API conectada e modelo de imagem disponível.':'API conectada. O modelo será validado na primeira geração.'};
    res.json({ok:true,configured:true,connected:true,textModel,imageModel,...openAiStatusCache});
  }catch(error){
    const info=friendlyApiError(error);
    openAiStatusCache={checkedAt:Date.now(),state:'error',message:info.message,code:info.code||error.code||'OPENAI_STATUS_ERROR'};
    res.json({ok:true,configured:true,connected:false,textModel,imageModel,...openAiStatusCache});
  }
});

app.post('/api/test-openai', requireAuth, requireAdmin, async (req, res) => {
  if (!hasKey()) return res.status(400).json({ error: 'A chave da API ainda não foi configurada.' });
  try {
    const models = await ai().models.list();
    const ids = models.data.map(m => m.id);
    const imageModel = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2';
    res.json({ ok: true, keyValid: true, imageModel, imageModelListed: ids.includes(imageModel), message: ids.includes(imageModel) ? 'Chave válida e modelo de imagem disponível.' : 'Chave válida, mas o modelo de imagem não apareceu na lista de acesso desta chave.' });
  } catch (error) {
    const info = friendlyApiError(error);
    console.error('Teste da API:', info.technical);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

app.get('/api/projects', async (req, res) => {
  const user = await currentUser(req);
  const entries = await fsp.readdir(STORAGE, { withFileTypes: true }).catch(() => []);
  const projects = [];
  for (const e of entries) if (e.isDirectory()) { const p = await readJson(path.join(STORAGE, e.name, 'project.json'), null); if (p && (user?.role === 'admin' || p.userId === user?.id)) projects.push(p); }
  projects.sort((a,b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  res.json({ projects });
});

app.post('/api/projects', async (req, res) => {
  const id = req.body.id || `${safe(req.body.name)}-${nowId()}`;
  const old = await readJson(metaPath(id), {});
  const user = await currentUser(req);
  if (old.userId && old.userId !== user.id && user.role !== 'admin')
    return res.status(403).json({error:'Este projeto pertence a outro cliente.'});
  const dir = projectDir(id);
  await fsp.mkdir(path.join(dir, 'references'), { recursive: true });
  await fsp.mkdir(path.join(dir, 'generated'), { recursive: true });
  await fsp.mkdir(path.join(dir, 'approved'), { recursive: true });
  await fsp.mkdir(path.join(dir, 'mockups'), { recursive: true });
  const project = { ...old, ...req.body, id, userId: old.userId || user.id, clientName: old.clientName || user.name, clientEmail: old.clientEmail || user.email || '', clientWhatsapp: old.clientWhatsapp || user.whatsapp || '', status: old.status || 'briefing', createdAt: old.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(), references: old.references || [], generations: old.generations || [], mockups: old.mockups || [], quotes:old.quotes||[], chat: old.chat || [] };
  await writeJson(metaPath(id), project);
  await syncProjectToAdminGenerations(project);
  res.json({ project });
});

const upload = multer({ storage: multer.diskStorage({
  destination: async (req, file, cb) => { const d = path.join(projectDir(req.params.id), 'references'); await fsp.mkdir(d, { recursive: true }); cb(null, d); },
  filename: (req, file, cb) => cb(null, `${Date.now()}-${safe(path.parse(file.originalname).name)}${path.extname(file.originalname).toLowerCase()}`)
}), limits: { fileSize: 15 * 1024 * 1024, files: 10 } });

app.post('/api/projects/:id/references', upload.array('files', 10), async (req, res) => {
  const project = await readJson(metaPath(req.params.id), null); if (!project) return res.status(404).json({ error: 'Projeto não encontrado.' });
  const notes = req.body.notes || '';
  const category = req.body.category || 'visual';
  const added = (req.files || []).map(f => ({ id: nowId(), originalName: f.originalname, filename: f.filename, type: f.mimetype, size: f.size, notes, category, useAsInspiration: true, doNotCopy: true, url: `/storage/projects/${safe(req.params.id)}/references/${encodeURIComponent(f.filename)}` }));
  project.references = [...(project.references || []), ...added]; project.updatedAt = new Date().toISOString();
  await writeJson(metaPath(req.params.id), project); res.json({ project, added });
});

app.delete('/api/projects/:id/references/:refId', async (req, res) => {
  const project = await readJson(metaPath(req.params.id), null); if (!project) return res.status(404).json({ error: 'Projeto não encontrado.' });
  const ref = (project.references || []).find(x => x.id === req.params.refId); if (ref) await fsp.unlink(path.join(projectDir(req.params.id), 'references', ref.filename)).catch(()=>{});
  project.references = (project.references || []).filter(x => x.id !== req.params.refId); project.updatedAt = new Date().toISOString(); await writeJson(metaPath(req.params.id), project); res.json({ project });
});

app.post('/api/projects/:id/chat', async (req, res) => {
  const project = await readJson(metaPath(req.params.id), null); if (!project) return res.status(404).json({ error: 'Projeto não encontrado.' });
  const text = String(req.body.text || '').trim(); if (!text) return res.status(400).json({ error: 'Mensagem vazia.' });
  project.chat = [...(project.chat || []), { role:'user', content:text, at:new Date().toISOString() }];
  let reply;
  if (!hasKey()) reply = 'Modo demonstração ativo. Para uma boa primeira proposta, confirme nome da marca, segmento, público, estilo, cores e o que deve ser evitado.';
  else {
    const response = await ai().responses.create({ model: process.env.OPENAI_TEXT_MODEL || 'gpt-4o-mini', instructions: SYSTEM, input: project.chat.slice(-20).map(m => ({ role:m.role, content:m.content })), max_output_tokens: 700 });
    reply = cleanChatText(response.output_text || 'Não consegui responder agora.');
  }
  project.chat.push({ role:'assistant', content:reply, at:new Date().toISOString() }); project.updatedAt = new Date().toISOString(); await writeJson(metaPath(req.params.id), project); res.json({ reply, project });
});

async function referenceSummary(project) {
  if (!hasKey() || !(project.references || []).length) return (project.references || []).map(r => `${r.category === 'font' ? 'Referência tipográfica' : 'Referência visual'} ${r.originalName}: ${r.notes || 'usar como inspiração sem copiar'}`).join('; ');
  const content = [{ type:'input_text', text:'Analise estas referências para orientar um logotipo original. Resuma estilo, cores, elementos úteis e o que não deve ser copiado. Seja conciso.' }];
  const analyzableReferences=(project.references||[]).filter(ref=>ref.type?.startsWith('image/')).slice(0,4);
  for (const ref of analyzableReferences) {
    const full = path.join(projectDir(project.id), 'references', ref.filename);
    if(!fs.existsSync(full))continue;
    try{
      const normalized=await sharp(full,{failOn:'error',density:150})
        .rotate()
        .flatten({background:'#ffffff'})
        .resize(1024,1024,{fit:'inside',withoutEnlargement:true})
        .png({compressionLevel:9,adaptiveFiltering:true})
        .toBuffer();
      content.push({ type:'input_image', image_url:`data:image/png;base64,${normalized.toString('base64')}` });
    }catch(error){
      console.warn(`Referência visual ignorada na análise (${ref.originalName||ref.filename}):`,error.message);
    }
  }
  if (content.length === 1) return (project.references || []).map(r => `${r.category === 'font' ? 'Referência tipográfica' : 'Referência visual'} ${r.originalName}: ${r.notes || ''}`).join('; ');
  const response = await ai().responses.create({ model: process.env.OPENAI_TEXT_MODEL || 'gpt-4o-mini', instructions: SYSTEM, input:[{ role:'user', content }], max_output_tokens:500 });
  return response.output_text || '';
}

const cleanReferenceInstruction = (value, maxLength=360) => String(value || '')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, maxLength);

function collectGenerationReferenceInputs(project, limit=5) {
  const inputs=[];
  const supportedExtensions=new Set(['.png','.jpg','.jpeg','.webp','.gif','.svg']);
  const selectedFontReference=project.selectedFontReference&&/^fonte-\d{2}$/.test(project.selectedFontReference)
    ? project.selectedFontReference
    : '';
  const selectedFontPath=selectedFontReference
    ? path.join(__dirname,'public','assets','font-references',`${selectedFontReference}.png`)
    : '';
  const reserveBuiltInFont=Boolean(selectedFontPath&&fs.existsSync(selectedFontPath));
  const uploadLimit=reserveBuiltInFont?Math.max(0,limit-1):limit;
  for(const ref of project.references||[]){
    if(inputs.length>=uploadLimit)break;
    if(!ref.filename)continue;
    const extension=path.extname(ref.filename||ref.originalName||'').toLowerCase();
    const isImage=String(ref.type||'').startsWith('image/')||supportedExtensions.has(extension);
    if(!isImage||ref.useAsInspiration===false)continue;
    const fullPath=path.join(projectDir(project.id),'references',ref.filename);
    if(!fs.existsSync(fullPath))continue;
    inputs.push({
      path:fullPath,
      label:`A referência visual ${ref.originalName||ref.filename}`,
      id:ref.id,
      originalName:ref.originalName||ref.filename,
      category:ref.category||'visual',
      notes:cleanReferenceInstruction(ref.notes),
      source:'upload'
    });
  }

  if(
    inputs.length<limit&&
    reserveBuiltInFont
  ){
    inputs.push({
      path:selectedFontPath,
      label:`A referência tipográfica ${selectedFontReference}`,
      id:selectedFontReference,
      originalName:`${selectedFontReference}.png`,
      category:'font',
      notes:'Usar o desenho, peso, contraste, curvas e ritmo das letras como direção tipográfica.',
      source:'built-in-font'
    });
  }
  return inputs;
}

function mandatoryReferencePrompt(inputs, startAt=1) {
  if(!inputs.length)return '';
  const descriptions=inputs.map((input,index)=>{
    const role=input.category==='font'?'REFERÊNCIA TIPOGRÁFICA':'REFERÊNCIA VISUAL';
    return `- IMAGEM ${startAt+index}: ${role} "${input.originalName}"${input.notes?`. Direção informada: ${input.notes}`:''}`;
  }).join('\n');
  return `REFERÊNCIAS VISUAIS OBRIGATÓRIAS ENVIADAS JUNTO COM ESTE PROMPT:
${descriptions}

Observe diretamente todas essas imagens antes de criar. Elas não são apenas anexos informativos e NÃO PODEM SER IGNORADAS. Extraia delas a linguagem visual, o nível de simplificação, a construção do símbolo, as proporções, a geometria ou organicidade, a relação entre símbolo e nome, o peso visual, o estilo tipográfico e a lógica de cores. Combine essas características com o briefing para criar uma marca nova e coerente.

Não copie nomes, slogans ou marcas existentes das referências. Não reproduza literalmente um símbolo protegido. Crie uma solução original para o nome do cliente, mas VISIVELMENTE ALINHADA AO PADRÃO ESTÉTICO DAS IMAGENS ENVIADAS. Não mostre as referências, não faça painel comparativo e não coloque miniaturas delas na resposta.`;
}

app.post('/api/projects/:id/analyze', async (req, res) => {
  const project = await readJson(metaPath(req.params.id), null); if (!project) return res.status(404).json({ error:'Projeto não encontrado.' });
  const refs = await referenceSummary(project);
  let analysis;
  if (!hasKey()) analysis = { positioning:'Marca profissional, clara e memorável', concept:'Símbolo autoral com leitura simples e presença comercial', visualDirection:'Logotipo completo em composição horizontal equilibrada', palette:['#12263A','#D6A94E','#FFFFFF'], typography:'Tipografia limpa, personalizada visualmente na própria imagem', avoid:'Clichês, excesso de detalhes e cópia das referências', referenceSummary:refs || 'Sem referências enviadas' };
  else {
    const prompt = `Retorne SOMENTE JSON válido com positioning, concept, visualDirection, palette (array HEX), typography, avoid e referenceSummary. Briefing: ${JSON.stringify({name:project.name, slogan:project.slogan, segment:project.segment, audience:project.audience, personality:project.personality, style:project.style, typographyStyle:project.typographyStyle, fontFamily:project.fontFamily, fontWeight:project.fontWeight, letterCase:project.letterCase, letterSpacing:project.letterSpacing, colors:project.colors, symbols:project.symbols, avoid:project.avoid})}. Referências: ${refs}`;
    const response = await ai().responses.create({ model:process.env.OPENAI_TEXT_MODEL || 'gpt-4o-mini', instructions:SYSTEM, input:prompt, max_output_tokens:800 });
    const clean = response.output_text.trim().replace(/^```json/i,'').replace(/```$/,'').trim(); analysis = JSON.parse(clean);
  }
  project.analysis = analysis; project.status='analyzed'; project.updatedAt=new Date().toISOString(); await writeJson(metaPath(project.id), project); res.json({ analysis, project });
});

function demoSvg(project) {
  const name = String(project.name || 'NOVA MARCA').replace(/[<>&]/g,'');
  const slogan = String(project.slogan || '').replace(/[<>&]/g,'');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="1024"><rect width="100%" height="100%" fill="#f7f5f0"/><g transform="translate(180 260)"><path d="M210 10C330 10 420 110 420 225S330 440 210 440 0 340 0 225 90 10 210 10Z" fill="#12263A"/><path d="M115 245c85-155 165-155 250 0-85-55-165-55-250 0Z" fill="#D6A94E"/><circle cx="210" cy="205" r="48" fill="#f7f5f0"/></g><text x="680" y="485" font-family="Arial, sans-serif" font-size="100" font-weight="700" fill="#12263A">${name}</text><text x="688" y="555" font-family="Arial, sans-serif" font-size="30" letter-spacing="8" fill="#9b7b38">${slogan}</text></svg>`;
}

async function performGeneration(projectId, authUser, body = {}) {
  const project = await readJson(metaPath(projectId), null); if (!project) { const e=new Error('Projeto não encontrado.'); e.status=404; throw e; }
  if(authUser.role!=='admin' && project.userId!==authUser.id){ const e=new Error('Você não tem acesso a este projeto.'); e.status=403; throw e; }
  const refs = project.analysis?.referenceSummary || await referenceSummary(project);
  const actualReferenceInputs=collectGenerationReferenceInputs(project);
  const revision = String(body.revision || '').trim();
  const sourceGenerationId = String(body.sourceGenerationId || project.currentGenerationId || '').trim();
  const sourceGeneration = (project.generations || []).find(g => g.id === sourceGenerationId) || (project.generations || []).at(-1) || null;
  const basePrompt = `Crie UMA ÚNICA IMAGEM de apresentação de logotipo completo e original. A imagem deve conter o símbolo e o nome escrito exatamente como: "${project.name || 'NOVA MARCA'}"${project.slogan ? `, com o slogan exatamente: "${project.slogan}"` : ', sem slogan'}. Segmento: ${project.segment || 'serviços'}. Público: ${project.audience || 'geral'}. Personalidade: ${project.personality || 'profissional e moderna'}. Estilo: ${project.style || 'minimalista premium'}. Direção tipográfica: ${project.typographyStyle || 'MIA escolhe automaticamente'}. Família de fonte de referência: ${project.fontFamily || 'automática pela MIA'}. Referência tipográfica visual selecionada: ${project.selectedFontReference || 'nenhuma'}. Peso visual: ${project.fontWeight || 'automático'}. Formato das letras: ${project.letterCase || 'automático'}. Espaçamento entre letras: ${project.letterSpacing || 'automático'}. As imagens marcadas como referência tipográfica devem orientar o desenho das letras, o peso, o contraste, as curvas e o ritmo, sem copiar uma marca existente. A tipografia deve fazer parte da própria imagem, com grafia exata, kerning profissional e alta legibilidade. Cores: ${project.colors || (project.analysis?.palette || []).join(', ') || 'azul escuro, dourado e branco'}. Símbolos/ideias: ${project.symbols || project.analysis?.concept || 'símbolo abstrato memorável'}. Evitar: ${project.avoid || project.analysis?.avoid || 'clichês, excesso de detalhes, mockups, fotografia, copiar marcas existentes'}. Referências analisadas: ${refs || 'nenhuma'}. Apresente o logotipo centralizado em fundo branco ou muito claro, sem cartão, sem fachada, sem papelaria, sem múltiplas versões, sem grade de construção. Apenas uma proposta principal limpa, profissional e comercial. Texto legível e grafia exata. Alta definição.

${mandatoryReferencePrompt(actualReferenceInputs)}`;
  const dir = path.join(projectDir(project.id), 'generated'); await fsp.mkdir(dir,{recursive:true});
  const extension = hasKey() ? 'png' : 'svg';
  const filename = `logo-${String((project.generations||[]).length+1).padStart(2,'0')}-${Date.now()}.${extension}`;
  const output = path.join(dir, filename);
  let demo = false;
  let editBased = false;
  let prompt = basePrompt;
  if (!hasKey()) { demo = true; const svg = demoSvg(project); await fsp.writeFile(output, Buffer.from(svg)); }
  else if (revision && sourceGeneration && path.extname(sourceGeneration.filename).toLowerCase() !== '.svg') {
    const sourcePath = path.join(dir, sourceGeneration.filename);
    if(!fs.existsSync(sourcePath)){ const e=new Error('A imagem original da proposta não foi encontrada. Abra novamente o projeto e tente outra geração.'); e.status=409; throw e; }
    const typographyRevision = /fonte|tipograf|letra|serifa|sans|manuscrit|caligraf|peso|bold|light|it[aá]lic|kerning|espa[cç]amento/i.test(revision);
    const revisionInstruction = typographyRevision
      ? `Edite a imagem de logotipo enviada mantendo rigorosamente o mesmo símbolo, conceito, composição, proporções, paleta, nome, slogan e identidade visual. ALTERE DE FORMA VISÍVEL E INEQUÍVOCA A TIPOGRAFIA conforme solicitado: ${revision}. A nova fonte deve ficar claramente diferente da versão anterior, com novo desenho de letras, peso, contraste, curvas, terminais e espaçamento coerentes com o pedido. Preserve o nome exatamente como "${project.name || ''}"${project.slogan ? ` e o slogan exatamente como "${project.slogan}"` : ''}. Não altere o símbolo nem as cores, salvo se o pedido disser isso explicitamente. Não adicione mockup, papelaria, sombra, fotografia ou versões extras. Entregue uma única imagem frontal e limpa.`
      : `Edite a imagem de logotipo enviada. Preserve rigorosamente o mesmo conceito, símbolo, composição, proporções, paleta, nome, slogan, tipografia e identidade visual. Faça somente esta alteração específica: ${revision}. Não crie uma proposta nova. Não substitua o símbolo. Não mude outros elementos que não foram solicitados. Não adicione mockup, papelaria, sombra, fotografia ou versões extras. Mantenha o nome exatamente como "${project.name || ''}"${project.slogan ? ` e o slogan exatamente como "${project.slogan}"` : ''}. Entregue uma única imagem frontal e limpa do mesmo logotipo com apenas a modificação pedida.`;
    const revisionReferences=actualReferenceInputs.slice(0,4);
    prompt=`${revisionInstruction}

A IMAGEM 1 é a proposta atual que deve ser editada.
${mandatoryReferencePrompt(revisionReferences,2)}`;
    const response = await withOpenAIImageInputs([
      {path:sourcePath,label:'A proposta anterior'},
      ...revisionReferences
    ], images => ai().images.edit({ model:process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2', image:images, prompt, size:'1536x1024', quality:'high', output_format:'png' }));
    await saveImageResult(response, output, 'a imagem alterada');
    editBased = true;
  } else if (revision) {
    { const e=new Error('Não foi possível localizar uma imagem anterior válida para aplicar a alteração. Gere uma proposta primeiro.'); e.status=409; throw e; }
  } else if (actualReferenceInputs.length) {
    const response = await withOpenAIImageInputs(actualReferenceInputs, images => ai().images.edit({ model:process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2', image:images, prompt, size:'1536x1024', quality:'high', output_format:'png' }));
    await saveImageResult(response, output, 'uma imagem');
  } else {
    const response = await ai().images.generate({ model:process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2', prompt, size:'1536x1024', quality:'high', output_format:'png' });
    await saveImageResult(response, output, 'uma imagem');
  }
  const referenceImagesUsed=actualReferenceInputs.map(input=>({id:input.id,originalName:input.originalName,category:input.category,source:input.source}));
  const generation = { id:nowId(), filename, mimeType: extension === 'png' ? 'image/png' : 'image/svg+xml', url:`/storage/projects/${safe(project.id)}/generated/${encodeURIComponent(filename)}`, prompt, revision, sourceGenerationId: editBased ? sourceGeneration.id : null, editBased, referenceBased:referenceImagesUsed.length>0, referenceImageCount:referenceImagesUsed.length, referenceImagesUsed, createdAt:new Date().toISOString(), approved:false, demo };
  project.generations = [...(project.generations||[]), generation];
  project.currentGenerationId=generation.id;
  project.status='proposal';
  project.updatedAt=new Date().toISOString();
  await writeJson(metaPath(project.id), project);
  await fsp.writeFile(path.join(projectDir(project.id), `prompt-${generation.id}.txt`), prompt, 'utf8');
  await syncProjectToAdminGenerations(project);
  return { generation, project };
}

const generationJobs = new Map();
function publicJob(job){ return { id:job.id, status:job.status, stage:job.stage, error:job.error||null, createdAt:job.createdAt, updatedAt:job.updatedAt, result:job.status==='completed'?job.result:null }; }

app.post('/api/projects/:id/generate', requireAuth, async (req,res)=>{
  const id=nowId();
  const job={id,status:'queued',stage:req.body?.revision?'Preparando alteração solicitada':'Preparando nova proposta',error:null,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),result:null,userId:req.authUser.id,projectId:req.params.id};
  generationJobs.set(id,job);
  res.status(202).json({job:publicJob(job)});
  setImmediate(async()=>{
    try{
      job.status='processing'; job.stage=req.body?.revision?'Editando a proposta anterior':'Gerando a proposta'; job.updatedAt=new Date().toISOString();
      job.result=await performGeneration(req.params.id, req.authUser, req.body||{});
      job.status='completed'; job.stage='Nova versão concluída'; job.updatedAt=new Date().toISOString();
    }catch(err){
      console.error('[generation-job]',err);
      job.status='failed'; job.error=err?.message||'Falha ao gerar a imagem.'; job.stage='Falha na geração'; job.updatedAt=new Date().toISOString();
    }
  });
});

app.get('/api/generation-jobs/:jobId', requireAuth, async (req,res)=>{
  const job=generationJobs.get(req.params.jobId);
  if(!job)return res.status(404).json({error:'Processo de geração não encontrado ou expirado.'});
  if(req.authUser.role!=='admin' && job.userId!==req.authUser.id)return res.status(403).json({error:'Você não tem acesso a este processo.'});
  res.json({job:publicJob(job)});
});

async function registerApproval(projectId, generationId, authUser) {
  const project=await readJson(metaPath(projectId),null); if(!project){ const e=new Error('Projeto não encontrado.'); e.status=404; throw e; }
  if(authUser.role!=='admin' && project.userId!==authUser.id){ const e=new Error('Você não tem acesso a este projeto.'); e.status=403; throw e; }
  const gen=(project.generations||[]).find(g=>g.id===generationId); if(!gen){ const e=new Error('Geração não encontrada.'); e.status=404; throw e; }

  const approvedAt=new Date().toISOString();
  project.generations=(project.generations||[]).map(g=>({...g,approved:g.id===gen.id}));
  project.currentGenerationId=gen.id;
  project.status='approved';
  project.approvedGenerationId=gen.id;
  project.approvedPreviewUrl=gen.url;
  project.approvedUrl=gen.url;
  project.approvedAt=approvedAt;
  project.approvedBy={id:authUser.id,name:authUser.name,role:authUser.role};
  project.finalizationStatus='pending';
  project.finalizationError=null;
  delete project.printUrl;
  delete project.printJpgUrl;
  delete project.printPdfUrl;
  delete project.printFile;
  delete project.finalizedAt;
  delete project.finalizedBy;
  project.updatedAt=approvedAt;
  await writeJson(metaPath(project.id),project);
  await syncProjectToAdminGenerations(project);
  return {ok:true,project,approval:{generationId:gen.id,approvedAt},finalizationRequired:true};
}

const cleanMockupField = (value, maxLength=180) => String(value || '')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, maxLength);

async function createDemoMockup(templatePath, logoPath, output) {
  const logo = await sharp(logoPath, { failOn: 'error', density: 150 })
    .rotate()
    .flatten({ background: '#ffffff' })
    .resize(300, 190, { fit: 'contain', background: '#ffffff' })
    .png()
    .toBuffer();
  const panel = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="250">' +
    '<rect width="360" height="250" rx="22" fill="white" fill-opacity=".94"/>' +
    '<rect x="1" y="1" width="358" height="248" rx="21" fill="none" stroke="#d9d7e5" stroke-width="2"/>' +
    '</svg>'
  );
  await sharp(templatePath, { failOn: 'error' })
    .rotate()
    .resize(1024, 1024, { fit: 'cover', position: 'centre' })
    .composite([
      { input: panel, left: 38, top: 38 },
      { input: logo, left: 68, top: 68 }
    ])
    .jpeg({ quality: 72, chromaSubsampling: '4:2:0', mozjpeg: true })
    .toFile(output);
}

async function normalizeMockupOutput(output) {
  const normalized = `${output}.normalized.jpg`;
  await sharp(output, { failOn: 'error' })
    .rotate()
    .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 72, chromaSubsampling: '4:2:0', mozjpeg: true })
    .toFile(normalized);
  await fsp.rm(output, { force: true });
  await fsp.rename(normalized, output);
  return sharp(output, { failOn: 'error' }).metadata();
}

async function performLegacyMockupKitGeneration(projectId,authUser,body={}) {
  const project=await readJson(metaPath(projectId),null);
  if(!project){const error=new Error('Projeto não encontrado.');error.status=404;throw error;}
  if(authUser.role!=='admin'&&project.userId!==authUser.id){const error=new Error('Você não tem acesso a este projeto.');error.status=403;throw error;}
  if(project.status!=='approved'||!project.approvedGenerationId){const error=new Error('Aprove um logotipo antes de criar o kit.');error.status=409;throw error;}
  const approved=(project.generations||[]).find(item=>item.id===project.approvedGenerationId);
  if(!approved){const error=new Error('O logotipo aprovado não foi encontrado.');error.status=404;throw error;}

  const logoPath=path.join(projectDir(project.id),'generated',approved.filename);
  if(!fs.existsSync(logoPath)){const error=new Error('O arquivo do logotipo aprovado não foi encontrado.');error.status=409;throw error;}
  const kitBasePath=path.join(MOCKUP_TEMPLATE_DIR,MOCKUP_KIT_BASE_FILENAME);
  if(!fs.existsSync(kitBasePath)){const error=new Error('A base única do kit veterinário não foi encontrada no servidor.');error.status=409;throw error;}
  const materials=MOCKUP_KIT_IDS.map(id=>MOCKUP_TEMPLATES.find(template=>template.id===id)).filter(Boolean);
  const personalization={
    name:cleanMockupField(body.name||project.name,120),
    subtitle:cleanMockupField(body.subtitle||project.slogan,160),
    phone:cleanMockupField(body.phone,80),
    email:cleanMockupField(body.email,120),
    social:cleanMockupField(body.social,100),
    address:cleanMockupField(body.address,180),
    notes:cleanMockupField(body.notes,500)
  };
  const suppliedData=Object.fromEntries(Object.entries(personalization).filter(([key,value])=>key!=='notes'&&value));
  const prompt=`Crie UMA ÚNICA IMAGEM FOTOGRÁFICA QUADRADA mostrando um kit completo de papelaria impressa com EXATAMENTE CINCO MATERIAIS reunidos na mesma cena:
1. cartão de visita frente e verso;
2. receituário ou papel timbrado;
3. carteira de vacinação com capa e páginas;
4. ficha de atendimento;
5. planejamento semanal.

ORDEM DAS IMAGENS:
- IMAGEM 1 é a BASE ÚNICA E OFICIAL DO KIT VETERINÁRIO. Ela já contém os cinco materiais completos na composição final e funciona como MOLDE TÉCNICO BLOQUEADO.
- siga diretamente essa única base para formato, quantidade de peças, dimensões visuais, conteúdo funcional, tabelas, campos, papel, perspectiva, câmera, iluminação e apresentação;
- IMAGEM 2 é o LOGOTIPO APROVADO e a única fonte para a nova identidade visual.

ENTREGA OBRIGATÓRIA:
- gere apenas UMA cena final, nunca cinco imagens;
- todos os cinco materiais precisam aparecer juntos, inteiros, reconhecíveis e bem distribuídos sobre uma única mesa de madeira;
- use perspectiva fotográfica realista, iluminação suave, sombras naturais, espessura de papel e pequenas sobreposições entre as peças;
- a cena deve parecer uma fotografia comercial coesa de um kit impresso, NÃO uma colagem, catálogo, grade, mosaico, painel comparativo ou cinco quadrados separados;
- não escreva números, legendas nem nomes dos materiais fora das próprias peças.

REGRA ABSOLUTA — PRESERVAÇÃO DO MOLDE:
- NÃO redesenhe, simplifique, reorganize, redimensione, mova, acrescente ou remova tabelas, linhas, colunas, grades, campos, caixas, títulos técnicos, horários, espaços de assinatura, áreas de preenchimento, páginas ou peças;
- mantenha exatamente a quantidade, a posição, o tamanho relativo, as margens, as proporções e a hierarquia de todos esses elementos;
- não troque a redação dos textos técnicos e não transforme tabelas em blocos genéricos;
- preserve também enquadramento, perspectiva, câmera, mesa, iluminação, sombras, dobras, sobreposições e espessura do papel.

ALTERE SOMENTE A CAMADA DE IDENTIDADE VISUAL:
- substitua o logotipo antigo pelo LOGOTIPO APROVADO, fiel à IMAGEM 2, posicionando-o de forma harmoniosa somente dentro das áreas de marca, cabeçalho, capa ou rodapé já disponíveis;
- substitua apenas nome, profissão ou slogan e contatos da marca de exemplo pelos dados fornecidos, sem apagar nem deslocar textos técnicos;
- extraia a paleta do logotipo aprovado e recolora somente as superfícies gráficas que já existem, como faixas, cabeçalhos, filetes, bordas e pequenos destaques, sem mudar sua forma, tamanho ou posição;
- recolora também as faixas, cabeçalhos, bordas, linhas e preenchimentos existentes das tabelas com essa paleta, mantendo exatamente a estrutura, o contraste e a legibilidade;
- mantenha o fundo principal claro, limpo e profissional e preserve a originalidade do modelo.

ELEMENTOS DECORATIVOS DA MARCA DE EXEMPLO:
- se houver cachorro, gato, mascote, flores, patas, fotografia ou ilustração claramente ligada à marca antiga, substitua somente dentro da mesma área decorativa, com ocupação, escala e posição equivalentes;
- use um elemento sutil derivado do conceito ou das formas do logotipo aprovado;
- não crie novas ilustrações onde o modelo não possuía uma área decorativa e nunca invada tabelas, campos ou áreas de escrita.

MARCA-D'ÁGUA:
- aplique o símbolo ou logotipo aprovado com aparência sutil, aproximadamente 5% a 10% de opacidade;
- A MARCA-D'ÁGUA SÓ PODE APARECER NO PLANO DE FUNDO DO PAPEL OU MATERIAL;
- ela deve ficar atrás do conteúdo existente e nunca apagar, cobrir, deslocar ou modificar tabelas, células, campos, linhas de preenchimento ou textos;
- não coloque marca-d'água fora do papel, na mesa, em primeiro plano ou como um novo bloco gráfico;
- não redesenhe o símbolo, não altere a grafia e não coloque uma caixa branca artificial sobre a fotografia.

DADOS DO CLIENTE, quando informados:
${JSON.stringify(suppliedData,null,2)}

${personalization.notes?`OBSERVAÇÃO DO CLIENTE: ${personalization.notes}`:'Não há observação adicional.'}

VERIFICAÇÃO FINAL: a saída contém uma única fotografia; os cinco materiais estão completos na mesma mesa; todas as tabelas, linhas, campos, títulos técnicos, dimensões visuais e posições permanecem iguais aos moldes; somente identidade, paleta, logotipo, dados da marca e elementos decorativos estritamente reservados foram adaptados; as marcas-d'água aparecem somente no plano de fundo dos materiais, atrás do conteúdo. Entregue somente o mockup final em baixa resolução, sem explicações.`;

  const mockupDir=path.join(projectDir(project.id),'mockups');
  await fsp.mkdir(mockupDir,{recursive:true});
  const mockupId=nowId();
  const kitBatchId=cleanMockupField(body.kitBatchId,80)||mockupId;
  const filename=`mockup-kit-5-materiais-${mockupId}.jpg`;
  const output=path.join(mockupDir,filename);
  let demo=false;

  if(!hasKey()){
    demo=true;
    await fsp.copyFile(kitBasePath,output);
  }else{
    const response=await withOpenAIImageInputs([
      {path:kitBasePath,label:'A base única oficial do kit veterinário com cinco materiais'},
      {path:logoPath,label:'O logotipo aprovado'}
    ],images=>ai().images.edit({
      model:process.env.OPENAI_IMAGE_MODEL||'gpt-image-2',
      image:images,
      prompt,
      size:'1024x1024',
      quality:'low',
      output_format:'jpeg',
      output_compression:72
    }));
    await saveImageResult(response,output,'o kit completo');
  }

  const metadata=await normalizeMockupOutput(output);
  const createdAt=new Date().toISOString();
  const mockup={
    id:mockupId,
    templateId:'kit-completo-5-materiais',
    templateName:'Kit completo — 5 materiais em 1 imagem',
    filename,
    mimeType:'image/jpeg',
    url:`/storage/projects/${safe(project.id)}/mockups/${encodeURIComponent(filename)}`,
    approvedGenerationId:approved.id,
    createdAt,
    lowResolution:true,
    width:metadata.width||1024,
    height:metadata.height||1024,
    quality:'low',
    format:'JPEG',
    outputCompression:72,
    identityMode:'identity-only',
    templatePreservation:'locked-single-master-layout-in-one-scene',
    watermarkRequired:true,
    singleComposite:true,
    profession:'veterinario',
    professionName:'Veterinário',
    kitBaseFilename:MOCKUP_KIT_BASE_FILENAME,
    materialCount:materials.length,
    outputImageCount:1,
    imageGenerationCalls:demo?0:1,
    kitBatchId,
    kitMaterials:materials.map(template=>({id:template.id,name:template.name})),
    demo,
    data:personalization
  };
  project.mockups=[...(project.mockups||[]),mockup];
  project.updatedAt=createdAt;
  await writeJson(metaPath(project.id),project);
  await fsp.writeFile(path.join(mockupDir,`prompt-kit-${mockupId}.txt`),prompt,'utf8');
  await syncProjectToAdminGenerations(project);
  return {mockup,project,kitBatchId,outputImageCount:1,materialCount:materials.length};
}

function resolveSelectedKitMaterials(body={}) {
  const requestedIds=[...new Set((Array.isArray(body.templateIds)?body.templateIds:[]).map(value=>String(value||'').trim()).filter(Boolean))];
  if(requestedIds.length<2){const error=new Error('Para gerar um kit, selecione 2 ou mais materiais.');error.status=400;throw error;}
  const materials=requestedIds.map(id=>MOCKUP_TEMPLATES.find(template=>template.id===id));
  if(materials.some(template=>!template)){const error=new Error('Um ou mais materiais selecionados não existem no catálogo.');error.status=400;throw error;}
  const professionIds=[...new Set(materials.map(template=>template.profession))];
  if(professionIds.length!==1){const error=new Error('Os materiais do kit devem pertencer à mesma profissão.');error.status=400;throw error;}
  if(body.profession&&String(body.profession)!==professionIds[0]){const error=new Error('A profissão informada não corresponde aos materiais selecionados.');error.status=400;throw error;}
  return materials;
}

async function createDemoSelectedMockupKit(templatePaths,logoPath,output) {
  const count=templatePaths.length;
  const columns=Math.ceil(Math.sqrt(count));
  const rows=Math.ceil(count/columns);
  const gap=14;
  const tileWidth=Math.floor((1024-gap*(columns+1))/columns);
  const tileHeight=Math.floor((1024-gap*(rows+1))/rows);
  const tiles=await Promise.all(templatePaths.map(templatePath=>sharp(templatePath,{failOn:'error'})
    .rotate()
    .resize(tileWidth,tileHeight,{fit:'contain',background:'#f7f5f1'})
    .jpeg({quality:76})
    .toBuffer()));
  const composites=tiles.map((input,index)=>({
    input,
    left:gap+(index%columns)*(tileWidth+gap),
    top:gap+Math.floor(index/columns)*(tileHeight+gap)
  }));
  const logo=await sharp(logoPath,{failOn:'error',density:150})
    .rotate()
    .flatten({background:'#ffffff'})
    .resize(190,105,{fit:'contain',background:'#ffffff'})
    .png()
    .toBuffer();
  composites.push({input:logo,left:417,top:22});
  await sharp({create:{width:1024,height:1024,channels:3,background:'#e7e0d6'}})
    .composite(composites)
    .jpeg({quality:72,chromaSubsampling:'4:2:0',mozjpeg:true})
    .toFile(output);
}

async function performMockupKitGeneration(projectId,authUser,body={}) {
  const project=await readJson(metaPath(projectId),null);
  if(!project){const error=new Error('Projeto não encontrado.');error.status=404;throw error;}
  if(authUser.role!=='admin'&&project.userId!==authUser.id){const error=new Error('Você não tem acesso a este projeto.');error.status=403;throw error;}
  if(project.status!=='approved'||!project.approvedGenerationId){const error=new Error('Aprove um logotipo antes de criar o kit.');error.status=409;throw error;}
  const materials=resolveSelectedKitMaterials(body);
  const approved=(project.generations||[]).find(item=>item.id===project.approvedGenerationId);
  if(!approved){const error=new Error('O logotipo aprovado não foi encontrado.');error.status=404;throw error;}

  const logoPath=path.join(projectDir(project.id),'generated',approved.filename);
  const templatePaths=materials.map(template=>path.join(MOCKUP_TEMPLATE_DIR,template.filename));
  if(!fs.existsSync(logoPath)){const error=new Error('O arquivo do logotipo aprovado não foi encontrado.');error.status=409;throw error;}
  if(templatePaths.some(templatePath=>!fs.existsSync(templatePath))){const error=new Error('Um dos modelos selecionados não foi encontrado no servidor.');error.status=409;throw error;}

  const professionId=materials[0].profession;
  const professionName=materials[0].professionName;
  const personalization={
    name:cleanMockupField(body.name||project.name,120),
    subtitle:cleanMockupField(body.subtitle||project.slogan,160),
    phone:cleanMockupField(body.phone,80),
    email:cleanMockupField(body.email,120),
    social:cleanMockupField(body.social,100),
    address:cleanMockupField(body.address,180),
    notes:cleanMockupField(body.notes,500)
  };
  const suppliedData=Object.fromEntries(Object.entries(personalization).filter(([key,value])=>key!=='notes'&&value));
  const materialList=materials.map((template,index)=>`${index+1}. ${template.name}`).join('\n');
  const imageOrder=materials.map((template,index)=>`- IMAGEM ${index+1}: molde técnico bloqueado de “${template.name}”.`).join('\n');
  const logoImageNumber=materials.length+1;
  const prompt=`Crie UMA ÚNICA IMAGEM FOTOGRÁFICA QUADRADA mostrando um kit profissional com EXATAMENTE ${materials.length} materiais selecionados, todos pertencentes à profissão ${professionName}:
${materialList}

ORDEM DAS IMAGENS:
${imageOrder}
- IMAGEM ${logoImageNumber}: LOGOTIPO APROVADO e única fonte para a nova identidade visual.

ENTREGA OBRIGATÓRIA:
- gere somente UMA imagem final e faça apenas UMA composição coesa com todos os ${materials.length} materiais;
- cada material selecionado deve aparecer inteiro, reconhecível e fiel ao seu próprio molde;
- organize os materiais juntos em uma cena fotográfica comercial harmoniosa, com perspectiva realista, iluminação suave, sombras naturais e pequenas sobreposições;
- não transforme o resultado em grade, catálogo, painel comparativo ou imagens separadas;
- não acrescente materiais que não foram selecionados e não misture elementos de outra profissão.

REGRA ABSOLUTA — CADA MOLDE É BLOQUEADO:
- preserve em cada material suas páginas, formato, proporções, tabelas, grades, linhas, colunas, células, campos, textos técnicos, margens, hierarquia e áreas de preenchimento;
- não simplifique, não resuma, não reconstrua, não crie e não remova estruturas funcionais;
- mantenha a aparência, perspectiva, espessura, dobras e acabamento físico definidos por cada referência.

ALTERE SOMENTE A IDENTIDADE VISUAL:
- substitua o logotipo antigo pelo LOGOTIPO APROVADO da IMAGEM ${logoImageNumber}, sem redesenhá-lo;
- substitua somente nome, profissão, slogan e contatos da marca de exemplo pelos dados fornecidos;
- extraia a paleta do logotipo e aplique-a às faixas, cabeçalhos, filetes, bordas, linhas e preenchimentos existentes, preservando forma, posição e legibilidade;
- aplique o símbolo como marca-d'água sutil, com aproximadamente 5% a 10% de opacidade, somente no fundo de cada material e sempre atrás do conteúdo;
- substitua elementos decorativos ligados à marca antiga somente dentro da área decorativa equivalente, sem invadir tabelas ou campos.

DADOS DO CLIENTE, quando informados:
${JSON.stringify(suppliedData,null,2)}

${personalization.notes?`OBSERVAÇÃO DO CLIENTE: ${personalization.notes}`:'Não há observação adicional.'}

VERIFICAÇÃO FINAL: a saída contém uma única fotografia com exatamente ${materials.length} materiais; todos correspondem às imagens selecionadas; nenhum modelo de outra profissão foi usado; cada estrutura técnica continua fiel; somente identidade visual, paleta, logotipo, dados e áreas decorativas reservadas foram adaptados. Entregue somente o mockup final em baixa resolução, sem explicações.`;

  const mockupDir=path.join(projectDir(project.id),'mockups');
  await fsp.mkdir(mockupDir,{recursive:true});
  const mockupId=nowId();
  const kitBatchId=cleanMockupField(body.kitBatchId,80)||mockupId;
  const filename=`mockup-kit-${materials.length}-materiais-${mockupId}.jpg`;
  const output=path.join(mockupDir,filename);
  let demo=false;

  if(!hasKey()){
    demo=true;
    await createDemoSelectedMockupKit(templatePaths,logoPath,output);
  }else{
    const imageInputs=[
      ...materials.map((template,index)=>({path:templatePaths[index],label:`Material selecionado ${index+1}: ${template.name}`})),
      {path:logoPath,label:'O logotipo aprovado'}
    ];
    const response=await withOpenAIImageInputs(imageInputs,images=>ai().images.edit({
      model:process.env.OPENAI_IMAGE_MODEL||'gpt-image-2',
      image:images,
      prompt,
      size:'1024x1024',
      quality:'low',
      output_format:'jpeg',
      output_compression:72
    }));
    await saveImageResult(response,output,'o kit personalizado');
  }

  const metadata=await normalizeMockupOutput(output);
  const createdAt=new Date().toISOString();
  const mockup={
    id:mockupId,
    templateId:`kit-personalizado-${professionId}`,
    templateName:`Kit personalizado — ${materials.length} materiais`,
    filename,
    mimeType:'image/jpeg',
    url:`/storage/projects/${safe(project.id)}/mockups/${encodeURIComponent(filename)}`,
    approvedGenerationId:approved.id,
    createdAt,
    lowResolution:true,
    width:metadata.width||1024,
    height:metadata.height||1024,
    quality:'low',
    format:'JPEG',
    outputCompression:72,
    identityMode:'identity-only',
    templatePreservation:'locked-selected-layouts-in-one-scene',
    watermarkRequired:true,
    singleComposite:true,
    profession:professionId,
    professionName,
    materialCount:materials.length,
    outputImageCount:1,
    imageGenerationCalls:demo?0:1,
    kitBatchId,
    kitBaseFilenames:materials.map(template=>template.filename),
    kitMaterials:materials.map(template=>({id:template.id,name:template.name})),
    demo,
    data:personalization
  };
  project.mockups=[...(project.mockups||[]),mockup];
  project.updatedAt=createdAt;
  await writeJson(metaPath(project.id),project);
  await fsp.writeFile(path.join(mockupDir,`prompt-kit-${mockupId}.txt`),prompt,'utf8');
  await syncProjectToAdminGenerations(project);
  return {mockup,project,kitBatchId,outputImageCount:1,materialCount:materials.length};
}

async function performMockupGeneration(projectId, authUser, body={}) {
  const project=await readJson(metaPath(projectId),null);
  if(!project){ const e=new Error('Projeto não encontrado.'); e.status=404; throw e; }
  if(authUser.role!=='admin' && project.userId!==authUser.id){ const e=new Error('Você não tem acesso a este projeto.'); e.status=403; throw e; }
  if(project.status!=='approved'||!project.approvedGenerationId){ const e=new Error('Aprove um logotipo antes de criar o mockup.'); e.status=409; throw e; }

  const template=MOCKUP_TEMPLATES.find(item=>item.id===String(body.templateId||''));
  if(!template){ const e=new Error('Escolha um modelo de material válido.'); e.status=400; throw e; }
  const approved=(project.generations||[]).find(item=>item.id===project.approvedGenerationId);
  if(!approved){ const e=new Error('O logotipo aprovado não foi encontrado.'); e.status=404; throw e; }

  const templatePath=path.join(MOCKUP_TEMPLATE_DIR,template.filename);
  const logoPath=path.join(projectDir(project.id),'generated',approved.filename);
  if(!fs.existsSync(templatePath)){ const e=new Error('O modelo de material não foi encontrado no servidor.'); e.status=409; throw e; }
  if(!fs.existsSync(logoPath)){ const e=new Error('O arquivo do logotipo aprovado não foi encontrado.'); e.status=409; throw e; }

  const personalization={
    name:cleanMockupField(body.name||project.name,120),
    subtitle:cleanMockupField(body.subtitle||project.slogan,160),
    phone:cleanMockupField(body.phone,80),
    email:cleanMockupField(body.email,120),
    social:cleanMockupField(body.social,100),
    address:cleanMockupField(body.address,180),
    notes:cleanMockupField(body.notes,500)
  };
  const suppliedData=Object.fromEntries(Object.entries(personalization).filter(([key,value])=>key!=='notes'&&value));
  const prompt=`Crie uma única prévia fotográfica de baixa resolução com ADAPTAÇÃO DE IDENTIDADE VISUAL, NÃO UM REDESENHO DO MODELO.

ORDEM DAS IMAGENS:
- A IMAGEM 1 É UM MOLDE TÉCNICO BLOQUEADO. Ela define exatamente o material, as dimensões visuais, o conteúdo funcional, o layout, o cenário e a perspectiva.
- IMAGEM 2 é o LOGOTIPO APROVADO e a única fonte para a nova identidade visual.

REGRA ABSOLUTA — NÃO ALTERAR O MOLDE TÉCNICO:
- MANTENHA EXATAMENTE TODAS AS TABELAS, grades, linhas, colunas, células, campos, caixas, títulos técnicos, textos funcionais, horários, espaços de assinatura e áreas de preenchimento;
- preserve a quantidade de linhas e colunas, o tamanho relativo, as margens, os alinhamentos, a hierarquia e a posição de cada elemento;
- não simplifique, não resuma, não reconstrua e não substitua tabelas por outros formatos;
- não crie, remova, mova nem redimensione folhas, páginas, peças ou áreas funcionais;
- preserve enquadramento, recorte, perspectiva, câmera, proporções, mesa, iluminação, sombras, espessura do papel, dobras e sobreposições.

ALTERE SOMENTE A CAMADA DE IDENTIDADE VISUAL:
- substitua o logotipo antigo pelo LOGOTIPO APROVADO, fiel à IMAGEM 2, em posição harmoniosa dentro da área de marca, cabeçalho, capa ou rodapé que já existe, sem mover conteúdo técnico para abrir espaço;
- substitua apenas nome, profissão ou slogan e contatos da marca de exemplo pelos dados fornecidos;
- extraia a paleta do logotipo e recolora somente elementos gráficos existentes, como faixas, cabeçalhos, filetes, contornos, bordas e pequenos destaques, sem alterar forma, espessura, tamanho ou posição;
- mantenha o fundo principal claro, limpo e profissional e preserve a originalidade do modelo.

ELEMENTOS DECORATIVOS DA MARCA DE EXEMPLO:
- se houver cachorro, gato, mascote, flores, patas, fotografia ou ilustração claramente ligada à identidade antiga, substitua somente dentro da mesma área decorativa e com ocupação, escala e posição equivalentes;
- use um elemento sutil derivado do conceito ou das formas do logotipo aprovado;
- não acrescente ilustrações onde o modelo não possuía uma área decorativa e nunca invada tabelas, campos ou áreas de escrita.

MARCA-D'ÁGUA:
- aplique o símbolo ou logotipo aprovado com baixa opacidade visual, aproximadamente 5% a 10%;
- A MARCA-D'ÁGUA SÓ PODE APARECER NO PLANO DE FUNDO DO PAPEL OU MATERIAL;
- ela deve ficar atrás do conteúdo existente e nunca apagar, cobrir, deslocar ou modificar tabelas, células, campos, linhas de preenchimento ou textos;
- não aplique marca-d'água fora do papel, na mesa, em primeiro plano ou como um novo bloco gráfico.

Use fielmente o logotipo aprovado da IMAGEM 2, sem redesenhar o símbolo, alterar o nome, a grafia ou as proporções. Remova somente o logotipo antigo e os dados comerciais de exemplo. Não altere a redação nem a posição dos textos técnicos.

VERIFICAÇÃO OBRIGATÓRIA ANTES DE ENTREGAR:
- o cenário e a perspectiva continuam iguais à referência estrutural;
- todas as dimensões visuais, tabelas, linhas, campos, títulos técnicos e posições continuam iguais ao modelo;
- nenhuma área funcional foi criada, removida, movida, simplificada ou redimensionada;
- somente cores dos elementos existentes, logotipo, dados da marca e detalhes decorativos estritamente reservados foram adaptados;
- existe uma aplicação principal fiel do logotipo;
- a marca-d'água aparece somente no plano de fundo do material, atrás do conteúdo, sem interferir em nenhum campo;
- o resultado mantém a originalidade do modelo e apresenta a nova marca com harmonia.

INSTRUÇÃO ESPECÍFICA PARA ESTE MODELO:
${template.identityDirection}

DADOS QUE DEVEM APARECER, quando informados:
${JSON.stringify(suppliedData,null,2)}

${personalization.notes?`OBSERVAÇÃO DO CLIENTE: ${personalization.notes}`:'Não há observação adicional.'}

Entregue somente o mockup final, sem explicações, sem comparativo e sem arte separada. Esta é uma prévia simples para tela, não um arquivo de impressão.`;

  const mockupDir=path.join(projectDir(project.id),'mockups');
  await fsp.mkdir(mockupDir,{recursive:true});
  const mockupId=nowId();
  const filename=`mockup-${template.id}-${mockupId}.jpg`;
  const output=path.join(mockupDir,filename);
  let demo=false;

  if(!hasKey()){
    demo=true;
    await createDemoMockup(templatePath,logoPath,output);
  }else{
    const response=await withOpenAIImageInputs([
      {path:templatePath,label:'O modelo de material'},
      {path:logoPath,label:'O logotipo aprovado'}
    ],images=>ai().images.edit({
      model:process.env.OPENAI_IMAGE_MODEL||'gpt-image-2',
      image:images,
      prompt,
      size:'1024x1024',
      quality:'low',
      output_format:'jpeg',
      output_compression:72
    }));
    await saveImageResult(response,output,'o mockup');
  }

  const metadata=await normalizeMockupOutput(output);
  const createdAt=new Date().toISOString();
  const mockup={
    id:mockupId,
    templateId:template.id,
    templateName:template.name,
    filename,
    mimeType:'image/jpeg',
    url:`/storage/projects/${safe(project.id)}/mockups/${encodeURIComponent(filename)}`,
    approvedGenerationId:approved.id,
    createdAt,
    lowResolution:true,
    width:metadata.width||1024,
    height:metadata.height||1024,
    quality:'low',
    format:'JPEG',
    outputCompression:72,
    identityMode:'identity-only',
    templatePreservation:'locked-technical-layout',
    watermarkRequired:true,
    demo,
    data:personalization
  };
  project.mockups=[...(project.mockups||[]),mockup];
  project.updatedAt=createdAt;
  await writeJson(metaPath(project.id),project);
  await fsp.writeFile(path.join(mockupDir,`prompt-${mockupId}.txt`),prompt,'utf8');
  await syncProjectToAdminGenerations(project);
  return {mockup,project};
}

const mockupJobs=new Map();
const mockupKitJobs=new Map();

app.post('/api/projects/:id/mockups/generate', requireAuth, async(req,res)=>{
  const project=await readJson(metaPath(req.params.id),null);
  if(!project)return res.status(404).json({error:'Projeto não encontrado.'});
  if(req.authUser.role!=='admin'&&project.userId!==req.authUser.id)return res.status(403).json({error:'Você não tem acesso a este projeto.'});
  if(project.status!=='approved'||!project.approvedGenerationId)return res.status(409).json({error:'Aprove um logotipo antes de criar o mockup.'});
  const requestedTemplateIds=[...new Set((Array.isArray(req.body?.templateIds)?req.body.templateIds:[]).map(value=>String(value||'').trim()).filter(Boolean))];
  if(requestedTemplateIds.length>1)return res.status(400).json({error:'Para gerar um mockup individual, deixe somente 1 material selecionado.'});
  const singleTemplateId=String(req.body?.templateId||requestedTemplateIds[0]||'');
  if(!singleTemplateId)return res.status(400).json({error:'Selecione exatamente 1 material para gerar o mockup individual.'});
  if(!MOCKUP_TEMPLATES.some(template=>template.id===singleTemplateId))return res.status(400).json({error:'O material selecionado não existe no catálogo.'});
  const generationBody={...(req.body||{}),templateId:singleTemplateId,templateIds:[singleTemplateId]};
  const activeKit=[...mockupKitJobs.values()].find(job=>job.projectId===req.params.id&&['queued','processing'].includes(job.status));
  if(activeKit)return res.status(409).json({error:'A imagem única do kit deste projeto ainda está sendo gerada.'});
  const active=[...mockupJobs.values()].find(job=>job.projectId===req.params.id&&['queued','processing'].includes(job.status));
  if(active)return res.status(202).json({job:publicJob(active)});

  const id=nowId();
  const job={id,status:'queued',stage:'Preparando o modelo escolhido',error:null,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),result:null,userId:req.authUser.id,projectId:req.params.id};
  mockupJobs.set(id,job);
  res.status(202).json({job:publicJob(job)});
  setImmediate(async()=>{
    try{
      job.status='processing';job.stage='Preservando o molde técnico e aplicando somente a identidade visual';job.updatedAt=new Date().toISOString();
      job.result=await performMockupGeneration(req.params.id,req.authUser,generationBody);
      job.status='completed';job.stage='Prévia econômica concluída';job.updatedAt=new Date().toISOString();
    }catch(error){
      console.error('[mockup-job]',error);
      job.status='failed';job.error=friendlyApiError(error).message||'Falha ao criar o mockup.';job.stage='Falha na geração';job.updatedAt=new Date().toISOString();
    }
  });
});

app.get('/api/mockup-jobs/:jobId',requireAuth,async(req,res)=>{
  const job=mockupJobs.get(req.params.jobId);
  if(!job)return res.status(404).json({error:'Processo de mockup não encontrado ou expirado.'});
  if(req.authUser.role!=='admin'&&job.userId!==req.authUser.id)return res.status(403).json({error:'Você não tem acesso a este processo.'});
  res.json({job:publicJob(job)});
});

function publicMockupKitJob(job){
  return {
    id:job.id,
    status:job.status,
    stage:job.stage,
    error:job.error||null,
    createdAt:job.createdAt,
    updatedAt:job.updatedAt,
    outputImageCount:1,
    materialCount:job.materialCount,
    result:job.status==='completed'?job.result:null
  };
}

app.post('/api/projects/:id/mockups/generate-kit',requireAuth,async(req,res)=>{
  const project=await readJson(metaPath(req.params.id),null);
  if(!project)return res.status(404).json({error:'Projeto não encontrado.'});
  if(req.authUser.role!=='admin'&&project.userId!==req.authUser.id)return res.status(403).json({error:'Você não tem acesso a este projeto.'});
  if(project.status!=='approved'||!project.approvedGenerationId)return res.status(409).json({error:'Aprove um logotipo antes de criar o kit.'});
  let selectedMaterials;
  try{selectedMaterials=resolveSelectedKitMaterials(req.body||{})}
  catch(error){return res.status(error.status||400).json({error:error.message})}
  const activeSingle=[...mockupJobs.values()].find(job=>job.projectId===req.params.id&&['queued','processing'].includes(job.status));
  if(activeSingle)return res.status(409).json({error:'A prévia individual deste projeto ainda está sendo gerada.'});
  const active=[...mockupKitJobs.values()].find(job=>job.projectId===req.params.id&&['queued','processing'].includes(job.status));
  if(active)return res.status(202).json({job:publicMockupKitJob(active)});

  const id=nowId();
  const job={
    id,
    status:'queued',
    stage:`Preparando ${selectedMaterials.length} materiais selecionados`,
    error:null,
    createdAt:new Date().toISOString(),
    updatedAt:new Date().toISOString(),
    result:null,
    userId:req.authUser.id,
    projectId:req.params.id,
    materialCount:selectedMaterials.length
  };
  mockupKitJobs.set(id,job);
  res.status(202).json({job:publicMockupKitJob(job)});
  setImmediate(async()=>{
    try{
      job.status='processing';
      job.stage=`Organizando ${selectedMaterials.length} materiais em uma única cena`;
      job.updatedAt=new Date().toISOString();
      job.result=await performMockupKitGeneration(req.params.id,req.authUser,{...(req.body||{}),kitBatchId:id});
      job.status='completed';
      job.stage='Kit personalizado concluído em uma imagem';
      job.updatedAt=new Date().toISOString();
    }catch(error){
      console.error('[mockup-kit-job]',error);
      job.status='failed';
      job.error=friendlyApiError(error).message||'Falha ao criar a imagem única do kit.';
      job.stage='Falha na geração do kit';
      job.updatedAt=new Date().toISOString();
    }
  });
});

app.get('/api/mockup-kit-jobs/:jobId',requireAuth,async(req,res)=>{
  const job=mockupKitJobs.get(req.params.jobId);
  if(!job)return res.status(404).json({error:'Processo de kit não encontrado ou expirado.'});
  if(req.authUser.role!=='admin'&&job.userId!==req.authUser.id)return res.status(403).json({error:'Você não tem acesso a este processo.'});
  res.json({job:publicMockupKitJob(job)});
});

async function performFinalization(projectId, authUser) {
  const project=await readJson(metaPath(projectId),null); if(!project){ const e=new Error('Projeto não encontrado.'); e.status=404; throw e; }
  if(authUser.role!=='admin'){ const e=new Error('A finalização em alta resolução é exclusiva do administrador.'); e.status=403; throw e; }
  if(project.status!=='approved'||!project.approvedGenerationId){ const e=new Error('O cliente ainda não aprovou uma proposta.'); e.status=409; throw e; }
  const gen=(project.generations||[]).find(g=>g.id===project.approvedGenerationId); if(!gen){ const e=new Error('A proposta aprovada não foi encontrada.'); e.status=404; throw e; }

  const src=path.join(projectDir(project.id),'generated',gen.filename);
  if(!fs.existsSync(src)){ const e=new Error('O arquivo da proposta aprovada não foi encontrado.'); e.status=409; throw e; }
  const approvedDir=path.join(projectDir(project.id),'approved');
  const printDir=path.join(approvedDir,'print');
  await fsp.mkdir(printDir,{recursive:true});

  // A finalização pesada só é iniciada pelo administrador, depois da aprovação instantânea do cliente.
  const refinedName='logo-aprovado-refinado.png';
  const refinedPath=path.join(approvedDir,refinedName);
  const printName='logo-aprovado-impressao-6144x4096-300dpi.png';
  const printPath=path.join(printDir,printName);
  let aiRefined=false;

  if (hasKey() && path.extname(src).toLowerCase() !== '.svg') {
    const approvalPrompt = `Recrie fielmente o logotipo da imagem enviada, preservando o mesmo símbolo, composição, nome escrito exatamente como "${project.name || ''}"${project.slogan ? ` e slogan exatamente como "${project.slogan}"` : ''}, cores, proporções, identidade visual e direção tipográfica escolhida (${project.typographyStyle || 'automática'}, referência ${project.fontFamily || 'automática'}, peso ${project.fontWeight || 'automático'}, formato ${project.letterCase || 'automático'}, espaçamento ${project.letterSpacing || 'automático'}). Faça apenas refinamento técnico: contornos mais nítidos, tipografia mais limpa e legível, espaçamentos profissionais, formas consistentes, fundo uniforme e acabamento premium. Não redesenhe o conceito, não crie outra marca, não adicione mockup, papelaria, sombra, textura, fotografia ou versões extras. Entregue uma única arte limpa, frontal e adequada para ampliação e impressão.`;
    try {
      const response = await withOpenAIImage(src, 'A proposta aprovada', image => ai().images.edit({
        model: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2',
        image,
        prompt: approvalPrompt,
        size: '1536x1024',
        quality: 'high',
        output_format: 'png'
      }));
      await saveImageResult(response, refinedPath, 'a finalização em alta qualidade');
      aiRefined=true;
    } catch (error) {
      console.error('Falha no refinamento por IA; usando a proposta aprovada:', error.message);
      await sharp(src).png().toFile(refinedPath);
    }
  } else {
    await sharp(src,{density:300}).png().toFile(refinedPath);
  }

  // Mestre raster para impressão: 6144 x 4096 px, 300 DPI, sem distorção.
  await sharp(refinedPath)
    .resize(6144,4096,{fit:'contain',background:{r:255,g:255,b:255,alpha:1},kernel:sharp.kernel.lanczos3})
    .withMetadata({density:300})
    .png({compressionLevel:9,adaptiveFiltering:true,palette:false})
    .toFile(printPath);

  const jpgName='logo-aprovado-impressao-6144x4096-300dpi.jpg';
  const jpgPath=path.join(printDir,jpgName);
  await sharp(refinedPath)
    .resize(6144,4096,{fit:'contain',background:{r:255,g:255,b:255,alpha:1},kernel:sharp.kernel.lanczos3})
    .withMetadata({density:300})
    .jpeg({quality:96,chromaSubsampling:'4:4:4',mozjpeg:true})
    .toFile(jpgPath);

  const pdfName='logo-aprovado-impressao-300dpi.pdf';
  const pdfPath=path.join(printDir,pdfName);
  const pdfDoc=await PDFDocument.create();
  const jpgBytes=await fsp.readFile(jpgPath);
  const embedded=await pdfDoc.embedJpg(jpgBytes);
  const pageWidth=6144/300*72;
  const pageHeight=4096/300*72;
  const page=pdfDoc.addPage([pageWidth,pageHeight]);
  page.drawImage(embedded,{x:0,y:0,width:pageWidth,height:pageHeight});
  pdfDoc.setTitle(`${project.name || 'Logotipo'} - arquivo aprovado`);
  pdfDoc.setProducer('MultixPrint MIA Logo Studio');
  await fsp.writeFile(pdfPath,await pdfDoc.save());

  const originalName=`logo-aprovado-original${path.extname(gen.filename) || '.png'}`;
  await fsp.copyFile(src,path.join(approvedDir,originalName));

  project.generations=(project.generations||[]).map(g=>({...g,approved:g.id===gen.id}));
  project.status='approved';
  project.approvedGenerationId=gen.id;
  project.approvedUrl=`/storage/projects/${safe(project.id)}/approved/${refinedName}`;
  project.printUrl=`/storage/projects/${safe(project.id)}/approved/print/${printName}`;
  project.printJpgUrl=`/storage/projects/${safe(project.id)}/approved/print/${jpgName}`;
  project.printPdfUrl=`/storage/projects/${safe(project.id)}/approved/print/${pdfName}`;
  project.printFile={filename:printName,width:6144,height:4096,dpi:300,format:'PNG',aiRefined,jpg:jpgName,pdf:pdfName};
  project.finalizationStatus='ready';
  project.finalizationError=null;
  project.finalizedAt=new Date().toISOString();
  project.finalizedBy={id:authUser.id,name:authUser.name};
  project.approvedAt=project.approvedAt||project.finalizedAt;
  project.updatedAt=project.finalizedAt;
  await writeJson(metaPath(project.id),project);
  await syncProjectToAdminGenerations(project);
  return {project,printFile:project.printFile};
}


app.post('/api/projects/:id/approve/:generationId', requireAuth, async (req,res,next) => {
  try{
    const result=await registerApproval(req.params.id,req.params.generationId,req.authUser);
    res.json(result);
  }catch(error){next(error)}
});

const finalizationJobs = new Map();
function publicFinalizationJob(job){ return { id:job.id,status:job.status,stage:job.stage,error:job.error||null,createdAt:job.createdAt,updatedAt:job.updatedAt,result:job.status==='completed'?job.result:null }; }

app.post('/api/projects/:id/finalize', requireAuth, requireAdmin, async (req,res) => {
  const project=await readJson(metaPath(req.params.id),null);
  if(!project)return res.status(404).json({error:'Projeto não encontrado.'});
  if(project.status!=='approved'||!project.approvedGenerationId)return res.status(409).json({error:'O cliente ainda não aprovou uma proposta.'});
  const active=[...finalizationJobs.values()].find(job=>job.projectId===req.params.id&&['queued','processing'].includes(job.status));
  if(active)return res.status(202).json({job:publicFinalizationJob(active)});
  const id=nowId();
  const job={id,status:'queued',stage:'Preparando arquivos finais',error:null,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),result:null,userId:req.authUser.id,projectId:req.params.id};
  finalizationJobs.set(id,job);
  res.status(202).json({job:publicFinalizationJob(job)});
  setImmediate(async()=>{
    try{
      job.status='processing'; job.stage='Gerando alta resolução, JPG e PDF'; job.updatedAt=new Date().toISOString();
      const processingProject=await readJson(metaPath(req.params.id),null);
      if(processingProject){
        processingProject.finalizationStatus='processing';
        processingProject.finalizationError=null;
        processingProject.updatedAt=job.updatedAt;
        await writeJson(metaPath(processingProject.id),processingProject);
      }
      job.result=await performFinalization(req.params.id,req.authUser);
      job.status='completed'; job.stage='Arquivos finais prontos para download'; job.updatedAt=new Date().toISOString();
    }catch(err){
      console.error('[finalization-job]',err);
      job.status='failed'; job.error=err?.message||'Falha ao finalizar os arquivos.'; job.stage='Falha na finalização'; job.updatedAt=new Date().toISOString();
      const failedProject=await readJson(metaPath(req.params.id),null);
      if(failedProject){
        failedProject.finalizationStatus='failed';
        failedProject.finalizationError=job.error;
        failedProject.updatedAt=job.updatedAt;
        await writeJson(metaPath(failedProject.id),failedProject).catch(()=>{});
      }
    }
  });
});

app.get('/api/finalization-jobs/:jobId', requireAuth, requireAdmin, async (req,res)=>{
  const job=finalizationJobs.get(req.params.jobId);
  if(!job)return res.status(404).json({error:'Processo de finalização não encontrado ou expirado.'});
  res.json({job:publicFinalizationJob(job)});
});



app.post('/api/projects/:id/print-order', requireAuth, async (req,res)=>{
  const project=await readJson(metaPath(req.params.id),null);
  if(!project)return res.status(404).json({error:'Projeto não encontrado.'});
  if(req.authUser.role!=='admin' && project.userId!==req.authUser.id)return res.status(403).json({error:'Você não tem acesso a este projeto.'});
  if(project.status!=='approved')return res.status(400).json({error:'Aprove o logotipo antes de solicitar materiais impressos.'});
  const items=Array.isArray(req.body.items)?req.body.items.filter(i=>i&&i.name&&Number(i.qty)>0).slice(0,20):[];
  if(!items.length)return res.status(400).json({error:'Selecione pelo menos um material.'});
  const order={id:`MP-${Date.now().toString().slice(-8)}`,projectId:project.id,clientId:req.authUser.id,clientName:req.authUser.name,clientEmail:req.authUser.email,items:items.map(i=>({id:String(i.id||''),name:String(i.name),qty:Number(i.qty)})),status:'solicitado',createdAt:new Date().toISOString()};
  project.printOrders=[...(project.printOrders||[]),order];
  project.updatedAt=new Date().toISOString();
  await writeJson(metaPath(project.id),project);
  await writeJson(path.join(projectDir(project.id),'print-orders',`${safe(order.id)}.json`),order);
  res.json({ok:true,order,project});
});

const QUOTE_STATUSES=new Set(['novo','em-analise','orcamento-enviado','aprovado','producao','concluido','cancelado']);
const QUOTE_FINISHES=new Set(['A definir','Couchê fosco','Couchê brilho','Laminação fosca','Laminação brilho','Papel reciclato','Outro']);

app.post('/api/projects/:id/quotes',requireAuth,async(req,res)=>{
  const project=await readJson(metaPath(req.params.id),null);
  if(!project)return res.status(404).json({error:'Projeto não encontrado.'});
  if(req.authUser.role!=='admin'&&project.userId!==req.authUser.id)return res.status(403).json({error:'Você não tem acesso a este projeto.'});
  if(project.status!=='approved')return res.status(409).json({error:'Aprove o logotipo antes de solicitar um orçamento.'});
  const mockup=(project.mockups||[]).find(item=>item.id===String(req.body.mockupId||''));
  if(!mockup)return res.status(404).json({error:'O mockup selecionado não foi encontrado.'});
  const quantity=Math.max(1,Math.min(100000,Math.round(Number(req.body.quantity)||1)));
  const requestedFinish=cleanMockupField(req.body.finish,80)||'A definir';
  const finish=QUOTE_FINISHES.has(requestedFinish)?requestedFinish:'Outro';
  const createdAt=new Date().toISOString();
  const quote={
    id:`ORC-${Date.now().toString().slice(-9)}`,
    projectId:project.id,
    mockupId:mockup.id,
    templateId:mockup.templateId,
    templateName:mockup.templateName,
    mockupUrl:mockup.url,
    clientId:project.userId,
    clientName:project.clientName||req.authUser.name,
    clientEmail:project.clientEmail||req.authUser.email||'',
    clientWhatsapp:project.clientWhatsapp||req.authUser.whatsapp||'',
    quantity,
    finish,
    size:cleanMockupField(req.body.size,100)||'A definir',
    notes:cleanMockupField(req.body.notes,700),
    status:'novo',
    createdAt
  };
  project.quotes=[...(project.quotes||[]),quote];
  project.updatedAt=createdAt;
  await writeJson(metaPath(project.id),project);
  await writeJson(path.join(projectDir(project.id),'quotes',`${safe(quote.id)}.json`),quote);
  await syncProjectToAdminGenerations(project);
  res.status(201).json({ok:true,quote,project});
});

app.patch('/api/projects/:id/quotes/:quoteId',requireAuth,requireAdmin,async(req,res)=>{
  const project=await readJson(metaPath(req.params.id),null);
  if(!project)return res.status(404).json({error:'Projeto não encontrado.'});
  const index=(project.quotes||[]).findIndex(item=>item.id===req.params.quoteId);
  if(index<0)return res.status(404).json({error:'Solicitação de orçamento não encontrada.'});
  const status=String(req.body.status||'');
  if(!QUOTE_STATUSES.has(status))return res.status(400).json({error:'Status de orçamento inválido.'});
  project.quotes[index]={...project.quotes[index],status,updatedAt:new Date().toISOString(),updatedBy:req.authUser.id};
  project.updatedAt=project.quotes[index].updatedAt;
  await writeJson(metaPath(project.id),project);
  await writeJson(path.join(projectDir(project.id),'quotes',`${safe(project.quotes[index].id)}.json`),project.quotes[index]);
  await syncProjectToAdminGenerations(project);
  res.json({ok:true,quote:project.quotes[index],project});
});

app.get('/api/projects/:id/download-approved', requireAuth, requireAdmin, async (req,res)=>{
  const project=await readJson(metaPath(req.params.id),null); if(!project?.printJpgUrl||!project?.printPdfUrl)return res.status(404).send('Arquivos aprovados ainda não foram gerados.');
  const dir=path.join(projectDir(req.params.id),'approved','print');
  res.attachment(`${safe(project.name || req.params.id)}-jpg-pdf.zip`);
  const archive=archiver('zip',{zlib:{level:9}}); archive.on('error',e=>res.status(500).end(e.message)); archive.pipe(res);
  archive.file(path.join(dir,project.printFile.jpg),{name:project.printFile.jpg});
  archive.file(path.join(dir,project.printFile.pdf),{name:project.printFile.pdf});
  archive.finalize();
});

app.get('/api/projects/:id/download-kit',requireAuth,requireAdmin,async(req,res)=>{
  const project=await readJson(metaPath(req.params.id),null);
  if(!project)return res.status(404).send('Projeto não encontrado.');
  const approved=(project.generations||[]).find(item=>item.id===project.approvedGenerationId);
  if(!approved&&!(project.mockups||[]).length)return res.status(404).send('O projeto ainda não possui arquivos para o kit.');
  res.attachment(`${safe(project.name||project.id)}-kit-completo.zip`);
  const archive=archiver('zip',{zlib:{level:9}});
  archive.on('error',error=>{if(!res.headersSent)res.status(500);res.end(error.message)});
  archive.pipe(res);
  if(approved?.filename){
    archive.file(path.join(projectDir(project.id),'generated',approved.filename),{name:`01-logotipo-aprovado/${approved.filename}`});
  }
  for(const mockup of project.mockups||[]){
    if(mockup?.filename)archive.file(path.join(projectDir(project.id),'mockups',mockup.filename),{name:`02-mockups/${mockup.filename}`});
  }
  if(project.finalizationStatus==='ready'&&project.printFile){
    const printDir=path.join(projectDir(project.id),'approved','print');
    for(const filename of [project.printFile.filename,project.printFile.jpg,project.printFile.pdf].filter(Boolean)){
      archive.file(path.join(printDir,filename),{name:`03-arquivos-finais-adm/${filename}`});
    }
  }
  archive.append(JSON.stringify({
    project:project.name||project.id,
    client:project.clientName||'',
    approvedAt:project.approvedAt||null,
    mockups:(project.mockups||[]).length,
    generatedAt:new Date().toISOString()
  },null,2),{name:'manifesto-do-kit.json'});
  archive.finalize();
});

app.get('/api/projects/:id/download-all', requireAuth, requireAdmin, async (req,res)=>{
  const dir=projectDir(req.params.id); if(!fs.existsSync(dir))return res.status(404).send('Projeto não encontrado');
  res.attachment(`${safe(req.params.id)}.zip`); const archive=archiver('zip',{zlib:{level:9}}); archive.on('error',e=>res.status(500).end(e.message)); archive.pipe(res); archive.directory(dir,false); archive.finalize();
});

app.post('/api/projects/:id/open-folder', requireAuth, async (req,res)=>{
  const dir=projectDir(req.params.id); await fsp.mkdir(dir,{recursive:true});
  if (IS_CLOUD) return res.status(409).json({error:'Abrir pasta está disponível apenas na instalação local. Na nuvem, use os botões de download.',path:dir});
  try { if(process.platform==='win32') spawn('explorer.exe',[dir],{detached:true}); else if(process.platform==='darwin') spawn('open',[dir],{detached:true}); else spawn('xdg-open',[dir],{detached:true}); res.json({ok:true,path:dir}); } catch(e){ res.status(500).json({error:e.message,path:dir}); }
});

mountPrintStudio(app, {
  requireAdmin, STORAGE_ROOT, projectDir, ai, hasKey, sharp, PDFDocument, multer
});

app.use((error, req, res, next) => {
  const info = friendlyApiError(error);
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}:`, info.technical);
  if (res.headersSent) return next(error);
  res.status(info.status).json({ error: info.message, code: info.code });
});

app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
app.use((err, req, res, next) => {
  console.error('Erro não tratado na rota:', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: err?.message || 'Erro interno do servidor.' });
});
process.on('uncaughtException', err => console.error('Erro não capturado:', err));
process.on('unhandledRejection', err => console.error('Promessa rejeitada:', err));
function isPortFree(port) {
  return new Promise(resolve => {
    const tester = net.createServer();
    tester.unref();
    tester.once('error', () => resolve(false));
    tester.listen(port, '127.0.0.1', () => tester.close(() => resolve(true)));
  });
}

async function findAvailablePort(startPort, maxAttempts = 50) {
  for (let offset = 0; offset < maxAttempts; offset += 1) {
    const candidate = startPort + offset;
    if (await isPortFree(candidate)) return candidate;
  }
  throw new Error(`Nenhuma porta livre encontrada entre ${startPort} e ${startPort + maxAttempts - 1}.`);
}

const ACTIVE_PORT = IS_CLOUD ? PREFERRED_PORT : await findAvailablePort(PREFERRED_PORT);
if (!IS_CLOUD) await fsp.writeFile(RUNTIME_PORT_FILE, String(ACTIVE_PORT), 'utf8');
process.env.ACTIVE_PORT=String(ACTIVE_PORT);
const LISTEN_HOST = IS_CLOUD ? '0.0.0.0' : '127.0.0.1';
const server = app.listen(ACTIVE_PORT, LISTEN_HOST, () => {
  console.log('');
  console.log('=====================================================');
  console.log(`  MIA LOGO STUDIO V${APP_VERSION} - SERVIDOR INICIADO`);
  console.log('=====================================================');
  console.log(`Ambiente: ${IS_CLOUD ? 'nuvem' : 'local'}`);
  console.log(`Escutando em ${LISTEN_HOST}:${ACTIVE_PORT}`);
  if (!IS_CLOUD && ACTIVE_PORT !== PREFERRED_PORT) {
    console.log(`A porta ${PREFERRED_PORT} estava ocupada.`);
    console.log(`Uma porta livre foi selecionada automaticamente: ${ACTIVE_PORT}`);
  }
  console.log(IS_CLOUD ? 'Use o domínio público fornecido pela plataforma.' : `Acesse: http://localhost:${ACTIVE_PORT}`);
  console.log('');
});
server.on('error', async error => {
  console.error('Falha ao iniciar o servidor:', error);
  if (!IS_CLOUD) { try { await fsp.rm(RUNTIME_PORT_FILE, { force: true }); } catch {} }
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    if (!IS_CLOUD) { try { await fsp.rm(RUNTIME_PORT_FILE, { force: true }); } catch {} }
    server.close(() => process.exit(0));
  });
}
