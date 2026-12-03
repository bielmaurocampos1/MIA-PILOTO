import fs from 'fs/promises';
import path from 'path';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const email = String(process.argv[2] || '').trim().toLowerCase();
const password = String(process.argv[3] || '');
if (!email || !email.includes('@')) throw new Error('E-mail ADM invalido.');
if (password.length < 8) throw new Error('A senha deve ter pelo menos 8 caracteres.');
const usersFile = path.join(__dirname, 'storage', 'users.json');
let users = [];
try { users = JSON.parse(await fs.readFile(usersFile, 'utf8')); } catch {}
const admin = {
  id: users.find(u => u.role === 'admin')?.id || `${Date.now()}-admin`,
  name: 'Administrador MultixPrint',
  email,
  passwordHash: await bcrypt.hash(password, 12),
  role: 'admin', active: true, mustChangePassword: false,
  createdAt: users.find(u => u.role === 'admin')?.createdAt || new Date().toISOString(),
  updatedAt: new Date().toISOString()
};
users = [admin, ...users.filter(u => u.role !== 'admin' && u.email !== email)];
await fs.mkdir(path.dirname(usersFile), { recursive: true });
await fs.writeFile(usersFile, JSON.stringify(users, null, 2), 'utf8');
console.log(`Login ADM redefinido: ${email}`);
