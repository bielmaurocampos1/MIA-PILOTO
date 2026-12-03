import path from 'node:path';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const catalogue = {
  G: ['Carteirinha Grande', 305, 207, 300, 200, 3, 2],
  C: ['Carteirinha Pequena', 305, 155, 300, 150, 3, 2],
  R: ['Receituário', 145, 205, 140, 200, 1, 1],
  RG: ['Receituário Grande', 210, 297, 200, 290, 1, 1],
  T: ['Timbrado A4', 210, 297, 210, 297, 1, 1],
  FA: ['Ficha de Atendimento', 210, 297, 210, 297, 1, 2]
};
const products = Object.fromEntries(Object.entries(catalogue).map(([code, [name, width, height, trimWidth, trimHeight, panels, faces]]) =>
  [code, { name, width, height, trimWidth, trimHeight, panels, faces }]));
const layouts = ['faixa', 'lateral', 'minimal'];
const motifs = ['nenhum', 'arcos', 'pontos', 'diagonal'];
const hex = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
const clean = (value, max) => typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max) : '';
const xml = value => String(value).replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
const error = (status, message) => Object.assign(new Error(message), {status});
const pt = millimeters => millimeters * 72 / 25.4;
const px = millimeters => Math.round(millimeters * 300 / 25.4);
const productFor = job => job.product || products[job.code];

function customProduct(input) {
  const name=clean(input?.name,75);
  const width=Number(input?.width), height=Number(input?.height);
  const trimWidth=Number(input?.trimWidth), trimHeight=Number(input?.trimHeight);
  const faces=Number(input?.faces), panels=Number(input?.panels);
  if (!name || ![width,height,trimWidth,trimHeight].every(n=>Number.isFinite(n)&&n>=45&&n<=330) ||
      trimWidth>width || trimHeight>height || ![1,2,3,4].includes(faces) ||
      ![1,2,3].includes(panels) || trimWidth/panels<50)
    throw error(422,'Confira as medidas em milímetros e o número de faces e painéis.');
  return {name,width,height,trimWidth,trimHeight,faces,panels};
}

function normalize(input, prior, product) {
  const panels = Array.isArray(input?.panels) ? input.panels : prior.panels;
  return {
    brand: prior.brand,
    layout: layouts.includes(input?.layout) ? input.layout : prior.layout,
    motif: motifs.includes(input?.motif) ? input.motif : (prior.motif || 'nenhum'),
    background: hex(input?.background, prior.background),
    accent: hex(input?.accent, prior.accent),
    text: hex(input?.text, prior.text),
    panels: prior.panels.map((panel, index) => ({
      title: typeof panels[index]?.title === 'string' ? clean(panels[index].title, 65) : panel.title,
      body: typeof panels[index]?.body === 'string' ? clean(panels[index].body, product.panels === 3 ? 840 : 2200) : panel.body
    }))
  };
}

function initial(product, project) {
  const brand = clean(project.name, 55);
  const accent = String(project.colors || '').match(/#[0-9a-f]{6}\b/i)?.[0] || '#235953';
  const vaccination = [
    ['Controle de peso e vermifugação', 'Data | Peso | Observações\n\nData | Produto | Próximo registro'],
    ['Calendário de vacinação', 'Vacina | Data | Próxima dose'],
    ['Carteira de vacinação', 'Animal: __________________\nEspécie: __________________\nTutor: __________________\nContato: __________________'],
    ...Array.from({length: 3}, () => ['Registro de vacinas', 'Data | Vacina | Lote | Revacinação\n\n\n\n\n\n\n\nCarimbo e assinatura:'])
  ];
  const sections = product.panels === 3 ? vaccination : [
    [product.name, product.name.startsWith('Receituário') ? 'Paciente: __________________\nTutor: __________________\n\n\n\n\n\n\n\nData: ____________\nAssinatura: __________________' : ''],
    ['Continuação do atendimento', 'Observações:\n\n\n\n\n\n\n\nAssinatura: __________________']
  ];
  return {
    layout:'faixa', motif:'nenhum', background:'#ffffff', accent, text:'#182825', brand,
    panels:Array.from({length:product.faces*product.panels}, (_, index) => {
      const [title, body]=sections[index] || ['', ''];
      return {title,body};
    })
  };
}

function lines(value, limit) {
  return value.split('\n').flatMap(paragraph => {
    const result = [];
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const pieces = Array.from(word);
      while (pieces.length > limit) {
        if (line) result.push(line);
        result.push(pieces.splice(0, limit).join(''));
        line = '';
      }
      const rest = pieces.join('');
      if (line && line.length + rest.length + 1 > limit) { result.push(line); line = ''; }
      line += (line && rest ? ' ' : '') + rest;
    }
    return [...result, line];
  });
}

export function printFace(product, design, face, logo, preview) {
  const { width, height, trimWidth, trimHeight, panels } = product;
  const left = (width - trimWidth) / 2;
  const top = (height - trimHeight) / 2;
  const panelWidth = trimWidth / panels;
  const margin = 5;
  const content = [`<rect width="${width}" height="${height}" fill="${design.background}"/>`];
  for (let panel = 0; panel < panels; panel++) {
    const x = left + panel * panelWidth + margin;
    const y = top + margin;
    const w = panelWidth - margin * 2;
    const section = design.panels[face * panels + panel];
    const title = lines(section.title, Math.floor(w / 2.8));
    const body = lines(section.body, Math.floor(w / 2.1));
    const brand = lines(design.brand, Math.floor(w / 2.1));
    const compact = trimHeight < 85;
    const headingY = y + (compact ? 19 : 40);
    const bodyY = headingY + title.length * (compact ? 4 : 6) + (compact ? 2 : 7);
    if (bodyY + (body.length - 1) * 5.1 > top + trimHeight - margin)
      throw error(422, `O texto excede o espaço da face ${face + 1}, painel ${panel + 1}. Reduza o texto ou divida em outro painel.`);
    const words = (list, baseline, step, size, fill, bold = false) => list.map((line, i) =>
      `<text x="${x + 3}" y="${baseline + i * step}" fill="${fill}" font-size="${size}" font-weight="${bold ? 700 : 400}">${xml(line)}</text>`).join('');
    const decoration = design.layout === 'faixa'
      ? `<rect x="${x}" y="${y}" width="${w}" height="${compact ? 15 : 30}" rx="2" fill="${design.accent}" fill-opacity=".13"/>`
      : design.layout === 'lateral'
        ? `<rect x="${x}" y="${y}" width="1.5" height="${trimHeight-2*margin}" fill="${design.accent}"/>`
        : `<line x1="${x}" y1="${y + 31}" x2="${x+w}" y2="${y + 31}" stroke="${design.accent}" stroke-width=".55"/>`;
    content.push(decoration);
    if (design.motif === 'arcos')
      content.push(`<path d="M ${x+w-27} ${y+30} Q ${x+w-25} ${y+5} ${x+w} ${y+4} M ${x+w-20} ${y+30} Q ${x+w-18} ${y+10} ${x+w} ${y+10}" fill="none" stroke="${design.accent}" stroke-width=".55" opacity=".32"/>`);
    if (design.motif === 'pontos')
      for (let dot=0; dot<12; dot++) content.push(`<circle cx="${x+w-4-(dot%4)*2.5}" cy="${y+5+Math.floor(dot/4)*2.5}" r=".48" fill="${design.accent}" opacity=".4"/>`);
    if (design.motif === 'diagonal')
      content.push(`<path d="M ${x+w-25} ${y} H ${x+w} V ${y+20} Z" fill="${design.accent}" opacity=".17"/>`);
    if (logo && (panels === 1 || panel === panels - 1))
      content.push(`<image x="${x+3}" y="${y+2}" width="${Math.min(w-6, 52)}" height="${compact ? 10 : 19}" preserveAspectRatio="xMinYMid meet" xlink:href="data:image/png;base64,${logo}"/>`);
    if (panels === 1 || panel === panels - 1)
      content.push(words(brand, y + (compact ? 14 : 25), 4, 3.3, design.text, true));
    content.push(words(title, headingY, compact ? 4 : 6, compact ? 3.65 : 4.8, design.text, true), words(body, bodyY, 5.1, 3.35, design.text));
  }
  if (preview) {
    for (let x = 10; x < width; x += 75)
      for (let y = 22; y < height; y += 35)
        content.push(`<text x="${x}" y="${y}" transform="rotate(-24 ${x} ${y})" font-size="5" font-weight="700" fill="#000" stroke="#fff" stroke-width=".14" opacity=".28">PROVA MULTIXPRINT</text>`);
  }
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}" font-family="DejaVu Sans, sans-serif">${content.join('')}</svg>`);
}

export function mountPrintStudio(app, {requireAdmin, STORAGE_ROOT, projectDir, ai, hasKey, sharp, PDFDocument, multer}) {
  const root = path.join(STORAGE_ROOT, 'print-studio-private');
  const base = '/api/projects/:id/print-studio';
  const limit = multer({storage:multer.memoryStorage(), limits:{fileSize:6*1024*1024, files:3, fields:3, fieldSize:12000}});
  const pending = new Set();
  const guarded = handler => async (req, res, next) => {
    if (!req.project) return res.status(404).json({error:'Projeto não encontrado.'});
    res.set('Cache-Control', 'private, no-store');
    try { await handler(req, res); }
    catch (e) { if (e.status && e.status < 500) res.status(e.status).json({error:e.message}); else next(e); }
  };
  const folder = req => path.join(root, encodeURIComponent(req.project.id));
  const state = async req => {
    try { return JSON.parse(await fs.readFile(path.join(folder(req),'studio.json'), 'utf8')); }
    catch (e) { if (e.code === 'ENOENT') return { jobs: [] }; throw e; }
  };
  const commit = async (req, data) => {
    const dir = folder(req);
    await fs.mkdir(dir, {recursive:true});
    const temp = path.join(dir, randomUUID()+'.tmp');
    try {
      await fs.writeFile(temp, JSON.stringify(data), {mode:0o600});
      await fs.rename(temp, path.join(dir,'studio.json'));
    } finally { await fs.rm(temp, {force:true}).catch(()=>{}); }
  };
  const mutate = handler => guarded(async (req,res) => {
    const key = req.project.id;
    if (pending.has(key)) throw error(409,'Aguarde a operação atual terminar.');
    pending.add(key);
    try { await handler(req,res,await state(req)); }
    finally { pending.delete(key); }
  });
  const jobFor = (data, id) => {
    const job = data.jobs.find(item => item.id === id);
    if (!job) throw error(404,'Material não encontrado.');
    return job;
  };
  const editable = (req, job, revision = req.body.revision) => {
    if (req.authUser.id !== job.owner && req.authUser.role !== 'admin') throw error(403,'Acesso restrito.');
    if (job.approvedAt) throw error(409,'A versão aprovada está fechada.');
    if (String(revision) !== String(job.revision)) throw error(409,'A arte mudou. Atualize a tela antes de continuar.');
  };
  const verify = (product, design) => {
    for (let face=0; face<product.faces; face++) printFace(product, design, face, '', false);
  };
  const logoFor = async (req, job) => (await fs.readFile(path.join(folder(req), job.id+'.png'))).toString('base64');
  const requireVisual = async buffer => {
    const image = sharp(buffer,{limitInputPixels:24000000, failOn:'error'});
    const meta = await image.metadata().catch(()=>null);
    if (!meta || !['png','jpeg','webp'].includes(meta.format)) throw error(422,'Envie uma referência em PNG, JPEG ou WebP.');
    return image.rotate().resize(1200,1200,{fit:'inside',withoutEnlargement:true}).png().toBuffer();
  };
  app.get(base, guarded(async (req,res) => res.json({products, ...(await state(req))})));
  app.post(base, requireAdmin, mutate(async (req,res,data) => {
    const {project} = req;
    const product = req.body.code === 'custom' ? customProduct(req.body.product) :
      Object.hasOwn(products, req.body.code) && products[req.body.code];
    const order = clean(req.body.order, 60);
    const approved = project.generations?.find(g => g.id === project.approvedGenerationId);
    if (!product || !order || !approved || project.status !== 'approved')
      throw error(422,'Informe o pedido, o material e use um projeto com logotipo aprovado.');
    if (data.jobs.length >= 100) throw error(422,'Este projeto atingiu o limite de materiais.');
    const job = {id:randomUUID(), code:req.body.code, product, order, owner:project.userId, revision:1, design:initial(product,project)};
    verify(product,job.design);
    const original = await fs.readFile(path.join(projectDir(project.id),'generated',path.basename(approved.filename)));
    const logo = approved.demo && approved.mimeType === 'image/svg+xml'
      ? await sharp(original,{limitInputPixels:24000000}).resize(1200,1200,{fit:'inside'}).png().toBuffer()
      : await requireVisual(original);
    await fs.mkdir(folder(req),{recursive:true});
    await fs.writeFile(path.join(folder(req), job.id+'.png'), logo, {mode:0o600});
    data.jobs.push(job);
    await commit(req,data);
    res.status(201).json({job});
  }));
  app.get(base+'/:job/preview/:face', guarded(async (req,res) => {
    const job = jobFor(await state(req),req.params.job);
    const product = productFor(job);
    const face = Number(req.params.face);
    if (!Number.isInteger(face) || face < 0 || face >= product.faces) throw error(404,'Face inexistente.');
    const svg = printFace(product, job.design, face, await logoFor(req,job), true);
    const preview = await sharp(svg,{density:150}).resize(960,690,{fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).jpeg({quality:68}).toBuffer();
    res.type('jpeg').send(preview);
  }));
  app.put(base+'/:job', mutate(async (req,res,data) => {
    const job = jobFor(data, req.params.job);
    editable(req,job);
    const product = productFor(job);
    const design = normalize(req.body.design, job.design, product);
    verify(product,design);
    job.design = design;
    job.revision++;
    await commit(req,data);
    res.json({job});
  }));
  app.post(base+'/:job/ai', limit.array('reference',3), mutate(async (req,res,data) => {
    const job = jobFor(data, req.params.job);
    editable(req,job);
    const instruction = clean(req.body.instruction, 5000);
    if (!instruction && !req.files.length) throw error(422,'Descreva o que deseja ou envie uma referência.');
    if (!hasKey()) throw error(503,'A IA está indisponível. Você pode editar manualmente.');
    const product = productFor(job);
    const content = [{type:'input_text',text:JSON.stringify({instruction, product, current:job.design})}];
    content.push({type:'input_image',image_url:'data:image/png;base64,'+await logoFor(req,job)});
    for (const reference of req.files) content.push({type:'input_image',image_url:'data:image/png;base64,'+(await requireVisual(reference.buffer)).toString('base64')});
    const result = await ai().responses.create({
      model:process.env.OPENAI_TEXT_MODEL || 'gpt-4o-mini',
      instructions:'Você edita papelaria da MultixPrint. Crie composições originais inspiradas na marca e nas referências. Retorne objeto JSON com design e reply. Design contém layout (faixa, lateral ou minimal), motif (nenhum, arcos, pontos ou diagonal), background, accent, text (hex de 6 dígitos), panels (array de objetos title e body na ordem de impressão). Preserve o número físico de faces e painéis. Pode limpar, reordenar ou copiar conteúdo entre painéis. Use dados fornecidos literalmente. Preserve textos que não foram afetados pelo pedido. Para calendário ou conteúdo clínico use somente o texto fornecido pela profissional, sem completar com recomendações. Reply é breve, em português.',
      input:[{role:'user',content}], text:{format:{type:'json_object'}}, max_output_tokens:5000
    });
    let response;
    try { response=JSON.parse(result.output_text); }
    catch { throw error(422,'O MIA não conseguiu montar esta alteração. Tente um pedido menor.'); }
    const design = normalize(response.design,job.design,product);
    verify(product,design);
    job.design=design;
    job.revision++;
    await commit(req,data);
    res.json({job,reply:clean(response.reply,500)||'Confira a nova prévia.'});
  }));
  app.post(base+'/:job/approve', mutate(async (req,res,data) => {
    const job = jobFor(data, req.params.job);
    if (req.authUser.id !== job.owner) throw error(403,'A aprovação deve ser feita pela cliente do pedido.');
    editable(req,job);
    const product = productFor(job);
    const logo = await logoFor(req,job);
    const pdf = await PDFDocument.create();
    for(let face=0;face<product.faces;face++){
      const svg = printFace(product, job.design, face, logo, false);
      const image = await sharp(svg,{density:300}).resize(px(product.width),px(product.height),{fit:'fill'}).flatten({background:'#fff'}).png().toBuffer();
      const page = pdf.addPage([pt(product.width),pt(product.height)]);
      page.drawImage(await pdf.embedPng(image),{x:0,y:0,width:page.getWidth(),height:page.getHeight()});
    }
    await fs.writeFile(path.join(folder(req),job.id+'.pdf'), await pdf.save(), {mode:0o600});
    job.approvedAt=new Date().toISOString();
    job.approvedRevision=job.revision;
    await commit(req,data);
    res.json({job});
  }));
  app.get(base+'/:job/pdf',requireAdmin, guarded(async (req,res) => {
    const job=jobFor(await state(req),req.params.job);
    if (!job.approvedAt) throw error(409,'A cliente ainda não aprovou este material.');
    res.download(path.join(folder(req),job.id+'.pdf'), `MultixPrint-${job.code}-${job.id}.pdf`);
  }));
}
